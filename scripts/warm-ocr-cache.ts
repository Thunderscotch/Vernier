// Docker build-time step (TODOS.md "Package the OCR model into the image").
// Warms BOTH engines' caches — the admin can flip the live engine at runtime
// (Admin Portal → MODELS → OCR ENGINE, src/lib/ocr/ocr.ts's getOcrEngineSetting()),
// so whichever one isn't warmed would pay a first-request network fetch (or
// fail outright on a locked-down production network) the moment someone
// switches to it. Running this once during the Docker BUILD stage (which has
// network egress) bakes both into the image.
//
// PaddleOCR: deliberately NOT `PaddleOcrService.downloadModels()` — that
// static helper only fetches the library's own built-in default model set,
// with no way to point it at a different one. `ocr.ts` uses
// `V5_EN_SERVER_MODEL` (see that file for why), so this constructs the exact
// same service and calls `initialize()` instead — the same code path
// `ocrLines()` runs at request time, guaranteeing the warmed cache actually
// matches what runtime asks for.
//
// Tesseract: `createWorker("eng")` triggers the same cache-populating
// download `ocrLines()`'s Tesseract path runs at request time (Node default
// cache path is the process cwd — see .gitignore's own comment on
// `/eng.traineddata`).
import { PaddleOcrService, V5_EN_SERVER_MODEL } from "ppu-paddle-ocr";
import { createWorker } from "tesseract.js";

(async () => {
  const paddle = new PaddleOcrService({ model: V5_EN_SERVER_MODEL });
  await paddle.initialize();
  await paddle.destroy();
  console.log("PaddleOCR model (V5_EN_SERVER_MODEL) cached for offline runtime use.");

  const tess = await createWorker("eng");
  await tess.terminate();
  console.log("Tesseract eng.traineddata cached for offline runtime use.");
})();
