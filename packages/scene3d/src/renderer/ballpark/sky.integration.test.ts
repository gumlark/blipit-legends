import { Color, Texture } from "three";
import { expect, it } from "vitest";

import { eveningAt, NIGHTFALL } from "./evening";
import { skyMaterial } from "./previewPark";
import { ATMOSPHERES, skyInputs } from "./sky";
import { weathered } from "./weather";

it.each([true, false])(
  "relights the same WebGPU sky on a weather change, nightfall and replay (photo %s)",
  (hasPhoto) => {
    const detail = new Texture();
    const photo = hasPhoto ? new Texture() : null;
    const { uniforms: u, light } = skyInputs(detail, ATMOSPHERES.sunset, photo);
    const material = skyMaterial(u);
    try {
      const bound = new Set<unknown>();
      material.colorNode!.traverse((node) => {
        if ("value" in node) bound.add(node.value);
        if ("object" in node) bound.add(node.object);
      });
      const cloud = weathered(eveningAt(4).atmosphere, {
        temperatureF: 95,
        wetness: 0.85,
        windMph: 7,
        windTowardDeg: 90,
      });
      const late = eveningAt(NIGHTFALL).atmosphere;
      expect(late.west.equals(late.sun)).toBe(false);
      expect(cloud.veil).toBeGreaterThan(0);
      for (const now of [cloud, eveningAt(10).atmosphere, late, ATMOSPHERES.sunset]) {
        light(now);
        for (const input of [u.earth, u.horizon, u.zenith, u.cloud, u.glow, u.sun])
          expect(bound.has(input.value)).toBe(true);
        for (const input of [u.cover, u.night, u.murk]) expect(bound.has(input)).toBe(true);
        if (photo) {
          for (const input of [u.real, u.veil, u.tint.value, photo])
            expect(bound.has(input)).toBe(true);
        }
        expect(u.sun.value.toArray()).toEqual(now.west.toArray());
        expect(u.earth.value.equals(new Color(now.fogColor))).toBe(true);
        expect(u.tint.value.equals(new Color(now.photoTint))).toBe(true);
        expect(u.zenith.value.equals(new Color(now.zenith))).toBe(true);
        expect(u.real.value).toBe(photo ? now.photo : 0);
        expect(u.night.value).toBe(now.night);
        expect(u.veil.value).toBe(now.veil);
        expect(u.murk.value).toBe(now.murk);
        expect(u.cover.value).toBe(now.cloudCover);
      }
    } finally {
      material.dispose();
      detail.dispose();
      photo?.dispose();
    }
  },
);
