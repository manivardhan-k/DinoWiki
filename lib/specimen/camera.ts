import { Matrix4, Quaternion, Vector3 } from "three";

// For the side-on study model, fit all eight corners of its actual box inside
// the viewport. The depth of each corner matters for a perspective camera.
export function fitDistanceForBox(
  halfSize: Vector3,
  direction: Vector3,
  fieldOfView: number,
  aspect: number,
) {
  const rotation = new Matrix4().lookAt(direction, new Vector3(), new Vector3(0, 1, 0));
  const toCameraSpace = new Quaternion().setFromRotationMatrix(rotation).invert();
  const tanVertical = Math.tan(fieldOfView * Math.PI / 360);
  const tanHorizontal = tanVertical * aspect;
  const corner = new Vector3();
  let distance = 0;
  for (const x of [-halfSize.x, halfSize.x]) {
    for (const y of [-halfSize.y, halfSize.y]) {
      for (const z of [-halfSize.z, halfSize.z]) {
        corner.set(x, y, z).applyQuaternion(toCameraSpace);
        const fit = Math.max(Math.abs(corner.x) / tanHorizontal, Math.abs(corner.y) / tanVertical);
        distance = Math.max(distance, corner.z + 1.22 * fit);
      }
    }
  }
  return distance;
}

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
