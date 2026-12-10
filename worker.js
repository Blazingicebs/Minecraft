export default {
  async fetch(request, env, ctx) {
    const base = "https://raw.githubusercontent.com/Blazingicebs/Minecraft/main/";
    const names = ["part00", "part01", "part02", "part03"];

    if (new URL(request.url).pathname === "/debug") {
      let out = "";
      for (const n of names) {
        const r = await fetch(base + n, { method: "HEAD" });
        out += n + ": status " + r.status + ", size " + r.headers.get("content-length") + "\n";
      }
      return new Response(out, { headers: { "content-type": "text/plain" } });
    }

    const { readable, writable } = new TransformStream();
    ctx.waitUntil((async () => {
      try {
        for (const n of names) {
          const r = await fetch(base + n);
          if (!r.ok) throw new Error(n + " failed: " + r.status);
          await r.body.pipeTo(writable, { preventClose: true });
        }
        await writable.close();
      } catch (e) {
        await writable.abort(e);
      }
    })());

    return new Response(readable, {
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }
}
