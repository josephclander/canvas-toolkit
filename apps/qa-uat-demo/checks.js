// apps/qa-uat-demo/checks.js
// Canvas checks. API calls reuse the browser's own session cookie, so no API
// token is needed: the test user can only see what they would see in the UI.

const ROLE_ALIASES = {
  student: 'StudentEnrollment', teacher: 'TeacherEnrollment', ta: 'TaEnrollment',
  designer: 'DesignerEnrollment', observer: 'ObserverEnrollment',
};

async function canvasApi(page, base, path) {
  const res = await page.request.get(new URL(path, base).href, { headers: { Accept: 'application/json' } });
  const text = (await res.text()).replace(/^while\(1\);/, ''); // Canvas JSON-hijack guard
  if (!res.ok()) throw new Error(`GET ${path} -> HTTP ${res.status()}`);
  return JSON.parse(text);
}

/** Who Canvas thinks is logged in. */
export async function checkIdentity(page, base, expect) {
  const me = await canvasApi(page, base, '/api/v1/users/self/profile');
  const got = me.login_id || me.primary_email || '';
  const want = expect.loginId;
  return {
    name: 'Logged in as the test user',
    pass: want ? got.toLowerCase() === want.toLowerCase() : Boolean(me.id),
    detail: `Canvas user "${me.name}" (login ${got || 'hidden'})${want ? `, expected ${want}` : ''}`,
    data: { canvasUserId: me.id, name: me.name },
  };
}

/** The course exists for this user, matches the expected name/code, and the user has the expected role. */
export async function checkCourse(page, base, expect) {
  const results = [];
  let course;
  try {
    course = await canvasApi(page, base, `/api/v1/courses/${expect.courseId}?include[]=term`);
  } catch (e) {
    return [{ name: `Enrolled in course ${expect.courseId}`, pass: false, detail: `Course not visible to this user (${e.message})` }];
  }
  results.push({ name: `Can open course ${expect.courseId}`, pass: true, detail: `${course.name} (${course.course_code})${course.term ? `, term ${course.term.name}` : ''}` });

  for (const [key, field] of [['courseName', 'name'], ['courseCode', 'course_code'], ['sisCourseId', 'sis_course_id']]) {
    if (expect[key] == null) continue;
    results.push({ name: `Course ${field} matches`, pass: course[field] === expect[key], detail: `got "${course[field] ?? '(not visible)'}", expected "${expect[key]}"` });
  }

  if (expect.role) {
    const want = ROLE_ALIASES[expect.role.toLowerCase()] || expect.role;
    const roles = (course.enrollments || []).map((e) => e.role || e.type);
    const active = (course.enrollments || []).filter((e) => (e.enrollment_state || 'active') === 'active');
    results.push({
      name: 'Enrolment role matches',
      pass: roles.includes(want) && active.length > 0,
      detail: `roles [${roles.join(', ') || 'none'}], expected ${want}${active.length ? '' : ' (no active enrolment)'}`,
    });
  }
  return results;
}

/** What the user actually sees on the page they landed on. */
export async function checkView(page, expect) {
  const results = [];
  const v = expect.view || {};
  for (const t of v.visibleText || []) {
    const ok = await page.getByText(t, { exact: false }).first().isVisible().catch(() => false);
    results.push({ name: `Sees "${t}"`, pass: ok, detail: ok ? 'visible' : 'not found on page' });
  }
  for (const t of v.hiddenText || []) {
    const shown = await page.getByText(t, { exact: false }).first().isVisible().catch(() => false);
    results.push({ name: `Does not see "${t}"`, pass: !shown, detail: shown ? 'visible but should be hidden' : 'not shown' });
  }
  if (v.navItems) {
    const got = (await page.locator('#section-tabs li a').allInnerTexts()).map((s) => s.trim()).filter(Boolean);
    const missing = v.navItems.filter((n) => !got.includes(n));
    const extra = v.navItemsExact ? got.filter((n) => !v.navItems.includes(n)) : [];
    results.push({
      name: 'Course navigation matches',
      pass: missing.length === 0 && extra.length === 0,
      detail: `menu: [${got.join(', ')}]${missing.length ? `; missing [${missing.join(', ')}]` : ''}${extra.length ? `; unexpected [${extra.join(', ')}]` : ''}`,
    });
  }
  for (const sel of v.visibleSelectors || []) {
    const ok = await page.locator(sel).first().isVisible().catch(() => false);
    results.push({ name: `Element ${sel} shown`, pass: ok, detail: ok ? 'visible' : 'not found' });
  }
  return results;
}
