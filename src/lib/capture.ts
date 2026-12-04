/** Exposed by the 3D canvas so the Render workspace can grab hi-res frames. */
export const captureBridge: { capture: ((scale: number) => Promise<string>) | null } = { capture: null }
