/* Dedicated, terminable compiler. Engine and font resources survive between jobs. */
importScripts("TypstCompiler.js");
var resources;
self.onmessage = async function (event) {
  var message = event.data;
  if (message.assets) { resources = message.assets; return; }
  try {
    var result = await self.MNITTypstCompiler.compile(Object.assign({}, message.job, resources));
    self.postMessage(typeof result === "string" ? { id: message.id, base64: result } : { id: message.id, skipped: true, reason: result.reason });
  } catch (error) {
    self.postMessage({ id: message.id, error: String(error.message || error).slice(0, 300) });
  }
};
