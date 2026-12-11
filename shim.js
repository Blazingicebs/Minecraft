/*wasm-imports-shim*/
(function () {
  if (typeof WebAssembly === "undefined" || !WebAssembly.Module) return;
  var Orig = WebAssembly.Module;
  var nativeImports = Orig.imports;
  var nativeExports = Orig.exports;
  var bytesOf = new WeakMap();

  function toBytes(b) {
    if (b instanceof ArrayBuffer) return new Uint8Array(b);
    if (ArrayBuffer.isView(b)) return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    return null;
  }
  function remember(m, b) {
    var u = toBytes(b);
    if (u && m && typeof m === "object") bytesOf.set(m, u);
    return m;
  }

  function Reader(u) {
    this.u = u;
    this.p = 8;
  }
  Reader.prototype.leb = function () {
    var r = 0, s = 0, b;
    do {
      b = this.u[this.p++];
      r += (b & 127) * Math.pow(2, s);
      s += 7;
    } while (b & 128);
    return r;
  };
  Reader.prototype.skipLeb = function () {
    var b;
    do { b = this.u[this.p++]; } while (b & 128);
  };
  Reader.prototype.name = function () {
    var n = this.leb();
    var s = new TextDecoder().decode(this.u.subarray(this.p, this.p + n));
    this.p += n;
    return s;
  };
  Reader.prototype.valtype = function () {
    var t = this.u[this.p++];
    if (t === 0x63 || t === 0x64) this.skipLeb();
  };
  Reader.prototype.limits = function () {
    var f = this.u[this.p++];
    this.leb();
    if (f & 1) this.leb();
    if (f & 8) this.leb();
  };
  Reader.prototype.section = function (wanted) {
    var u = this.u;
    this.p = 8;
    while (this.p < u.length) {
      var id = u[this.p++];
      var size = this.leb();
      if (id === wanted) return true;
      this.p += size;
    }
    return false;
  };

  var IMPORT_KINDS = ["function", "table", "memory", "global", "tag"];

  function parseImports(u) {
    var r = new Reader(u), out = [];
    if (!r.section(2)) return out;
    var n = r.leb();
    for (var i = 0; i < n; i++) {
      var mod = r.name();
      var nm = r.name();
      var k = u[r.p++];
      if (k === 0) { r.leb(); }
      else if (k === 1) { r.valtype(); r.limits(); }
      else if (k === 2) { r.limits(); }
      else if (k === 3) { r.valtype(); r.p++; }
      else if (k === 4) { r.p++; r.leb(); }
      else throw new Error("unknown import kind " + k);
      out.push({ module: mod, name: nm, kind: IMPORT_KINDS[k] });
    }
    return out;
  }

  function parseExports(u) {
    var r = new Reader(u), out = [];
    if (!r.section(7)) return out;
    var n = r.leb();
    for (var i = 0; i < n; i++) {
      var nm = r.name();
      var k = u[r.p++];
      r.leb();
      out.push({ name: nm, kind: IMPORT_KINDS[k] });
    }
    return out;
  }

  function imports(m) {
    try {
      return nativeImports.call(Orig, m);
    } catch (e) {
      var u = bytesOf.get(m);
      if (!u) throw e;
      return parseImports(u);
    }
  }
  function exports_(m) {
    try {
      return nativeExports.call(Orig, m);
    } catch (e) {
      var u = bytesOf.get(m);
      if (!u) throw e;
      return parseExports(u);
    }
  }

  var origCompile = WebAssembly.compile;
  WebAssembly.compile = function (b) {
    return origCompile.apply(this, arguments).then(function (m) { return remember(m, b); });
  };
  var origInstantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = function (b) {
    return origInstantiate.apply(this, arguments).then(function (r) {
      if (r && r.module) remember(r.module, b);
      return r;
    });
  };
  if (WebAssembly.compileStreaming) {
    WebAssembly.compileStreaming = function (src) {
      return Promise.resolve(src)
        .then(function (resp) { return resp.arrayBuffer(); })
        .then(function (buf) { return WebAssembly.compile(buf); });
    };
  }
  if (WebAssembly.instantiateStreaming) {
    WebAssembly.instantiateStreaming = function (src, imp) {
      return Promise.resolve(src)
        .then(function (resp) { return resp.arrayBuffer(); })
        .then(function (buf) { return WebAssembly.instantiate(buf, imp); });
    };
  }

  WebAssembly.Module = new Proxy(Orig, {
    construct: function (target, args, newTarget) {
      var m = Reflect.construct(target, args, newTarget === undefined ? target : target);
      return remember(m, args[0]);
    },
    get: function (target, prop, recv) {
      if (prop === "imports") return imports;
      if (prop === "exports") return exports_;
      return Reflect.get(target, prop, target);
    }
  });
})();
