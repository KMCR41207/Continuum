import { expect, test, vi } from "vitest";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Texture } from "three";
import { disposeScene } from "../../src/lib/disposeScene";

test("releases shared model resources once across meshes and material arrays", () => {
  const root = new Group();
  const geometry = new BoxGeometry();
  const texture = new Texture();
  const material = new MeshBasicMaterial({ map: texture });
  const second = new MeshBasicMaterial({ map: texture });
  root.add(
    new Mesh(geometry, material),
    new Mesh(geometry, [material, second]),
  );
  const releases = [geometry, texture, material, second].map((resource) =>
    vi.spyOn(resource, "dispose"),
  );
  disposeScene(root);
  releases.forEach((release) => expect(release).toHaveBeenCalledTimes(1));
});
