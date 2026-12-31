import { CanvasTexture, NearestFilter, SRGBColorSpace } from 'three';
import { buildCritter } from '../components/PlayerCritter';

/** Paints a player's critter for the 3D scenes. */
export const createCritterTexture = (name) => {
  const { colour, rows } = buildCritter(name);
  const canvas = document.createElement('canvas');
  canvas.width = 12;
  canvas.height = 11;
  const pen = canvas.getContext('2d');
  if (pen) rows.forEach((row, y) => [...row].forEach((cell, x) => {
    if (cell === '.') return;
    pen.fillStyle = cell === 'o' ? '#ffffff' : colour;
    pen.fillRect(x + 1, y + 1, 1, 1);
  }));
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  return map;
};
