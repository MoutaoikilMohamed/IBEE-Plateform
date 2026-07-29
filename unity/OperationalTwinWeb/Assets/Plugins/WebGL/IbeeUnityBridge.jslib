mergeInto(LibraryManager.library, {
  IbeeUnitySignalSelected: function (signalType) {
    if (window.IbeeUnitySignalSelected) {
      window.IbeeUnitySignalSelected(UTF8ToString(signalType));
    }
  }
});
