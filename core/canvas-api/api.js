// core/canvas-api/api.js
// Named Canvas endpoints. When you add one, remember to add its scope to
// CANVAS_OAUTH_SCOPE in the workspace .env if you use oauth2.
import { createCanvasClient } from "./client.js";

export function createCanvasApi(env = process.env) {
  const client = createCanvasClient(env);

  return {
    client,

    // GET /api/v1/courses/:course_id
    courseDetails(courseId) {
      if (!courseId) throw new Error("courseId is required");
      return client.get(`/api/v1/courses/${courseId}`);
    },

    // GET /api/v1/courses/:course_id/settings
    courseSettings(courseId) {
      if (!courseId) throw new Error("courseId is required");
      return client.get(`/api/v1/courses/${courseId}/settings`);
    },
  };
}
