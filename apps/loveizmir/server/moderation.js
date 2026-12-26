const fs = require("node:fs");
const path = require("node:path");

// Mount behind the same /api origin as the mobile app. Never use the request
// host or a client-supplied member ID for session validation.
function createModerationHandler(db, authenticate) {
  function reply(res, code, data = {}) {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  }

  return async (req, res) => {
    if (!["GET", "POST"].includes(req.method)) return reply(res, 405);
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) return reply(res, 401);
    try {
      const member = await authenticate(auth);
      if (typeof member !== "string" || !member) return reply(res, 401);
      if (req.method === "GET") {
        const rows = db
          .prepare(
            "SELECT publisher FROM listing_moderation WHERE member_id = ? AND action = 'block'",
          )
          .all(member);
        return reply(res, 200, { blocked: rows.map((row) => row.publisher) });
      }

      let body = "";
      for await (const chunk of req.setEncoding("utf8")) {
        body += chunk;
        if (body.length > 2048) return reply(res, 413);
      }
      const { action, listingId, publisher } = JSON.parse(body) ?? {};
      const valid = (value) =>
        typeof value === "string" && value.trim() && value.length <= 256;
      if (
        !["report", "block"].includes(action) ||
        !valid(listingId) ||
        !valid(publisher)
      ) {
        return reply(res, 400);
      }
      db.prepare(
        "INSERT INTO listing_moderation (member_id, action, listing_id, publisher) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
      ).run(member, action, listingId, publisher);
      return reply(res, 200, { accepted: true });
    } catch (error) {
      return reply(res, error instanceof SyntaxError ? 400 : 503);
    }
  };
}

let handler;
function serveModeration(req, res) {
  if (!handler) {
    try {
      const origin = new URL(process.env.LOVEIZMIR_AUTH_ORIGIN);
      if (origin.protocol !== "https:" || !process.env.LOVEIZMIR_MODERATION_DB)
        throw new Error();
      const { DatabaseSync } = require("node:sqlite");
      const db = new DatabaseSync(process.env.LOVEIZMIR_MODERATION_DB);
      db.exec(
        fs.readFileSync(
          path.join(__dirname, "migrations/001_listing_moderation.sql"),
          "utf8",
        ),
      );
      handler = createModerationHandler(db, async (authorization) => {
        const response = await fetch(new URL("/api/auth/user", origin), {
          headers: { authorization },
          redirect: "error",
          signal: AbortSignal.timeout(5000),
        });
        return response.ok ? (await response.json()).user?.id : null;
      });
    } catch {
      res.writeHead(503);
      return res.end();
    }
  }
  return handler(req, res);
}

module.exports = { createModerationHandler, serveModeration };
