/**
 * @curtain/avatar: avatar v3 on the device (D19, D31, D32). The pure parts (shape checks, the build and wear steps) from
 * here; the browser parts from their own entries, loaded on first use: `@curtain/avatar/face` (the face scan, MediaPipe),
 * `@curtain/avatar/camera` (the selfie camera with its guide), `@curtain/avatar/image` (canvas helpers).
 */
export * from './shape';
export * from './build';
