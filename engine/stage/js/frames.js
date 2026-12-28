// ---- Frames with scripts of their own. Each has its own context, and with it all of these scripts once more, so that its classes are its own.
// There is one stage in Rust behind them: one set of devices and numbers, and the limits count for the page with all its frames. What Rust
// tells, it tells the stage of the page, which hands it on. A page without such frames has only the functions of its own.

/** A frame has come. From the first one on, news go to all: who does not know a number does nothing. */
stage.join = (s) => {
  if (!frames.size && !stage.joined) { stage.joined = true; for (const k of ['turn', 'done', 'beforePicture', 'afterPicture', 'flush', 'fault', 'lost']) { const own = stage[k]; stage[k] = (...a) => { own(...a); for (const f of [...frames]) guard(() => f[k](...a)); }; } }
  frames.add(s);
};
if (mainStage) {
  mainStage.join(stage);
  /** The frame has gone: its canvases, devices and fonts go, and nothing here holds its context any more. */
  stage.end = () => {
    mainStage.leave(stage); for (const x of stage.contexts()) guard(() => x._lose(true)); heldGL.clear();
    for (const [v] of devices) { heldGPU.delete(v); guard(() => native.deviceEnd(v)); } devices.clear(); guard(() => stage.fonts.clear());
  };
}
stage.leave = (s) => { frames.delete(s); };
/** The card has gone, with all that was on it: pages know that as a lost context and a lost device. */
stage.loseAll = (why) => { for (const x of stage.contexts()) guard(() => x._lose()); for (const [v] of devices) guard(() => stage.lost(v, why)); heldGL.clear(); heldGPU.clear(); };
