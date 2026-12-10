export default {
  async fetch() {
    const r = await fetch("https://raw.githubusercontent.com/Blazingicebs/Minecraft/main/index.html");
    return new Response(r.body, {
      status: r.status,
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }
}
