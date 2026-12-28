// What both models need to start. The files are published with the app, so no request goes anywhere else.
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

export const program = { wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl };
export const modelPath = (file: string) => `${import.meta.env.BASE_URL}vision/${file}`;

/**
 * MediaPipe takes every picture through WebGL, also when the processor does the work. An ordinary canvas works in every
 * Safari; the hidden kind it would choose itself doesn't. `free` gives the memory back at once: a phone has little.
 */
export function surface(): { canvas: HTMLCanvasElement; free: () => void } {
  const canvas = document.createElement('canvas');
  return { canvas, free: () => { canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); canvas.width = canvas.height = 0; } };
}
