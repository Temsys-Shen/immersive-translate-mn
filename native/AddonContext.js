(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITAddonContext = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function studySetId(study) {
    if (!study) return "";
    var candidates = [study.topicid, study.topicId, study.notebookId];
    var controller = study.notebookController;
    if (controller) {
      candidates.push(controller.topicid, controller.notebookId, controller.identifier);
    }
    for (var index = 0; index < candidates.length; index++) {
      var value = candidates[index];
      if (value === undefined || value === null) continue;
      var text = String(value);
      if (text) return text;
    }
    return "";
  }

  function resolveScope(addon) {
    var studyId = "";
    var docMd5 = "";
    try {
      var study = Application.sharedInstance().studyController(addon.window);
      studyId = studySetId(study);
      var dc = study && study.readerController ? study.readerController.currentDocumentController : null;
      if (dc && dc.docMd5) docMd5 = String(dc.docMd5);
    } catch (error) { /* Scene can change during a request. */ }
    if (studyId) return { scope: "studySet", key: "studySet:" + studyId };
    if (docMd5) return { scope: "document", key: "document:" + docMd5 };
    return { scope: "none", key: "" };
  }

  function glossaryPath(addon) {
    try {
      var root = MNITTranslationFiles.cacheRoot({ mainPath: addon.mainPath });
      return root ? root + "/glossary.json" : "";
    } catch (error) {
      return "";
    }
  }

  function userGlossaryEntries(addon) {
    var target = resolveScope(addon);
    if (!target.key) return [];
    return MNITGlossaryState.activeEntries(function () { return target; }, glossaryPath(addon));
  }

  return {
    resolveScope: resolveScope,
    userGlossaryEntries: userGlossaryEntries,
  };
});
