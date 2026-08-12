export function fitDistanceForSphere(
  radius: number,
  verticalFieldOfViewDegrees: number,
  aspect: number,
  padding = 1.15,
) {
  if (radius <= 0 || verticalFieldOfViewDegrees <= 0 || aspect <= 0 || padding < 1) {
    throw new Error("Camera fit inputs must describe a positive sphere, field of view, and aspect");
  }
  const verticalFieldOfView = (verticalFieldOfViewDegrees * Math.PI) / 180;
  const horizontalFieldOfView = 2 * Math.atan(Math.tan(verticalFieldOfView / 2) * aspect);
  const limitingFieldOfView = Math.min(verticalFieldOfView, horizontalFieldOfView);
  return (radius / Math.sin(limitingFieldOfView / 2)) * padding;
}
