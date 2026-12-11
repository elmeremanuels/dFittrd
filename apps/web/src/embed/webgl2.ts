/** WebGL2 on a throwaway canvas (the viewer chunk is not loaded for this check). */
export function hasWebGL2(): boolean {
  try {
    if (typeof document === 'undefined') return false;
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}
