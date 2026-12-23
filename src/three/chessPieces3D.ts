import * as THREE from 'three';
import type { ChessColor } from '../shared/types';
import type { ChessMaterialBundle } from './chessMaterials';

export type PieceTypeKey = 'p' | 'r' | 'n' | 'b' | 'q' | 'k';

export interface BuiltPiece3D {
  group: THREE.Group;
  hitbox: THREE.Mesh;
}

export interface PieceGeometryCache {
  buildPiece: (
    type: PieceTypeKey,
    color: ChessColor,
    materials: ChessMaterialBundle,
    enableShadows: boolean
  ) => BuiltPiece3D;
  dispose: () => void;
}

import { createPieceGeometryBag } from './chessPieceGeometries';

export function createPieceGeometryCache(): PieceGeometryCache {
  const {
    hitboxMat,
    hitPawn,
    hitRook,
    hitKnight,
    hitBishop,
    hitQueen,
    hitKing,
    pieceShadowSmall,
    pieceShadowMed,
    pieceShadowLarge,
    feltSmall,
    feltMed,
    feltLarge,
    collarSmall,
    collarSmallNeck,
    creaseSmallStep,
    creasePawnNeck,
    collarMed,
    collarMedUpper,
    creaseMedStep,
    collarLarge,
    creaseLargeStep,
    creaseQueenWaist,
    creaseKingWaist,
    pawnBody,
    pawnHead,
    rookBody,
    creaseRookMid,
    creaseRookTop,
    rookInnerRim,
    rookCourtDisc,
    rookMerlon,
    rookMerlonCap,
    knightBase,
    knightHead,
    knightBridle,
    knightNoseBand,
    knightManePlate,
    knightTopCrest,
    knightEyeStud,
    knightEarTrim,
    knightCheekRein,
    bishopBody,
    bishopBand,
    bishopMitreCleft,
    bishopCleftEdge,
    bishopLotusCap,
    bishopFinial,
    queenBody,
    queenCrownRing,
    queenUpperCrown,
    queenVelvetCushion,
    queenCrownTine,
    queenPearl,
    queenOrb,
    queenOrbBand,
    kingBody,
    kingNeckRing,
    kingCrownBand,
    kingVelvetCap,
    kingCrownArch,
    kingMonde,
    kingMondeBand,
    kingLotusCollar,
    kingCrownDiamond,
    kingDiamondBand,
    dispose,
  } = createPieceGeometryBag();

  const addMesh = (
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    enableShadows: boolean,
    pos?: [number, number, number],
    rotY?: number
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rotY !== undefined) m.rotation.y = rotY;
    m.castShadow = enableShadows;
    m.receiveShadow = enableShadows;
    parent.add(m);
    return m;
  };

  const buildPiece = (
    type: PieceTypeKey,
    color: ChessColor,
    materials: ChessMaterialBundle,
    enableShadows: boolean
  ): BuiltPiece3D => {
    const group = new THREE.Group();
    const isWhite = color === 'w';
    const bodyMat = isWhite ? materials.whitePieceMaterial : materials.blackPieceMaterial;
    const topCapMat = isWhite ? materials.whiteTopCapMaterial : materials.blackTopCapMaterial;
    const velvetMat = isWhite ? materials.whiteCrownVelvetMaterial : materials.blackCrownVelvetMaterial;
    const collarMat = isWhite ? materials.whiteCollarMaterial : materials.blackCollarMaterial;
    const creaseMat = isWhite ? materials.whiteCreaseMaterial : materials.blackCreaseMaterial;
    const feltMat = isWhite ? materials.whiteFeltMaterial : materials.blackFeltMaterial;

    let hitGeo: THREE.BufferGeometry = hitPawn;
    let hitCenterY = 0.42;

    switch (type) {
      case 'p': {
        addMesh(group, pieceShadowSmall, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltSmall, feltMat, false, [0, 0.022, 0]);
        addMesh(group, pawnBody, bodyMat, enableShadows);
        addMesh(group, collarSmall, collarMat, enableShadows, [0, 0.098, 0]);
        addMesh(group, creaseSmallStep, creaseMat, false, [0, 0.165, 0]);
        addMesh(group, creasePawnNeck, creaseMat, false, [0, 0.455, 0]);
        addMesh(group, collarSmallNeck, collarMat, enableShadows, [0, 0.515, 0]);
        // Clean, uncluttered smooth Pawn head for immediate contrast against all noble pieces
        addMesh(group, pawnHead, bodyMat, enableShadows, [0, 0.655, 0]);
        hitGeo = hitPawn;
        hitCenterY = 0.37;
        break;
      }

      case 'r': {
        addMesh(group, pieceShadowMed, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltMed, feltMat, false, [0, 0.023, 0]);
        addMesh(group, rookBody, bodyMat, enableShadows);
        addMesh(group, collarMed, collarMat, enableShadows, [0, 0.108, 0]);
        addMesh(group, creaseMedStep, creaseMat, false, [0, 0.195, 0]);
        addMesh(group, creaseRookMid, creaseMat, false, [0, 0.445, 0]);
        addMesh(group, collarMedUpper, collarMat, enableShadows, [0, 0.675, 0]);
        addMesh(group, creaseRookTop, creaseMat, false, [0, 0.758, 0]);
        // Deep dark recessed courtyard contrasts sharply with the 4 chunky battlements around the rim
        addMesh(group, rookCourtDisc, feltMat, false, [0, 0.705, 0]);
        addMesh(group, rookInnerRim, creaseMat, false, [0, 0.77, 0]);
        const turretRadius = 0.215;
        for (let i = 0; i < 4; i++) {
          const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const mx = Math.cos(angle) * turretRadius;
          const mz = Math.sin(angle) * turretRadius;
          addMesh(group, rookMerlon, bodyMat, enableShadows, [mx, 0.845, mz], -angle);
          addMesh(group, rookMerlonCap, collarMat, enableShadows, [mx, 0.942, mz], -angle);
        }
        hitGeo = hitRook;
        hitCenterY = 0.42;
        break;
      }

      case 'n': {
        addMesh(group, pieceShadowMed, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltMed, feltMat, false, [0, 0.023, 0]);
        addMesh(group, knightBase, bodyMat, enableShadows);
        addMesh(group, collarMed, collarMat, enableShadows, [0, 0.108, 0]);
        addMesh(group, creaseMedStep, creaseMat, false, [0, 0.205, 0]);
        addMesh(group, collarMedUpper, collarMat, enableShadows, [0, 0.275, 0]);

        // Turn warhorse head ~62° into classic Staunton 3/4 side profile so snout, ears & mane read clearly from 52°–71° above!
        const headGroup = new THREE.Group();
        headGroup.position.set(0, 0.265, 0);
        headGroup.rotation.y = isWhite ? -1.08 : Math.PI - 1.08;
        headGroup.scale.set(1.06, 1.05, 1.06);
        group.add(headGroup);

        addMesh(headGroup, knightHead, bodyMat, enableShadows);
        // Sculpted bridle collar, proud outer muzzle band & cheek rein wrapping OUTSIDE the beveled horse head
        addMesh(headGroup, knightBridle, collarMat, false, [0, 0.08, 0.0]);
        const noseBand = addMesh(headGroup, knightNoseBand, creaseMat, enableShadows, [0, 0.505, -0.325]);
        noseBand.rotation.x = 0.48;
        const cheekRein = addMesh(headGroup, knightCheekRein, collarMat, false, [0, 0.455, -0.175]);
        cheekRein.rotation.x = -0.34;
        // Proud overhead-visible dorsal nasal bridge blaze sitting cleanly ON TOP of the snout & forehead
        const browCrest = addMesh(headGroup, knightTopCrest, creaseMat, enableShadows, [0, 0.655, -0.225]);
        browCrest.rotation.x = -0.44;
        // 5 proud sculpted mane crest plates tracing the outer sweeping neck curve (z = +0.20..+0.36)
        const maneSteps: Array<[number, number, number]> = [
          [0.745, 0.185, 0.62],
          [0.64, 0.29, 0.42],
          [0.51, 0.345, 0.2],
          [0.36, 0.335, 0.02],
          [0.21, 0.275, -0.16],
        ];
        for (const [my, mz, tiltX] of maneSteps) {
          const plate = addMesh(headGroup, knightManePlate, creaseMat, enableShadows, [0, my, mz]);
          plate.rotation.x = tiltX;
        }
        // Proud twin pointed ear caps & surface-mounted eyes for unmistakable horse silhouette on light squares
        for (const side of [-1, 1]) {
          const ear = addMesh(headGroup, knightEarTrim, creaseMat, enableShadows, [
            side * 0.082,
            0.805,
            -0.025,
          ]);
          ear.rotation.z = -side * 0.16;
          addMesh(headGroup, knightEyeStud, creaseMat, false, [side * 0.146, 0.565, -0.155]);
        }
        hitGeo = hitKnight;
        hitCenterY = 0.46;
        break;
      }

      case 'b': {
        addMesh(group, pieceShadowMed, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltMed, feltMat, false, [0, 0.023, 0]);
        addMesh(group, bishopBody, bodyMat, enableShadows);
        addMesh(group, collarMed, collarMat, enableShadows, [0, 0.108, 0]);
        addMesh(group, creaseMedStep, creaseMat, false, [0, 0.205, 0]);
        addMesh(group, bishopBand, collarMat, enableShadows, [0, 0.705, 0]);
        // Bold high-contrast diagonal mitre slash across the smooth pointed dome (no busy vertical ribs)
        const cleft = addMesh(group, bishopMitreCleft, creaseMat, false, [0, 0.945, 0]);
        cleft.rotation.z = 0.58;
        cleft.rotation.y = 0.45;
        const cleftEdge = addMesh(group, bishopCleftEdge, collarMat, false, [0.02, 0.975, 0]);
        cleftEdge.rotation.z = 0.58;
        cleftEdge.rotation.y = 0.45;
        // Clean pedestal collar + large unmistakable round top finial orb
        addMesh(group, bishopLotusCap, collarMat, enableShadows, [0, 1.095, 0]);
        addMesh(group, bishopFinial, collarMat, enableShadows, [0, 1.18, 0]);
        hitGeo = hitBishop;
        hitCenterY = 0.48;
        break;
      }

      case 'q': {
        addMesh(group, pieceShadowLarge, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltLarge, feltMat, false, [0, 0.024, 0]);
        addMesh(group, queenBody, bodyMat, enableShadows);
        addMesh(group, collarLarge, collarMat, enableShadows, [0, 0.118, 0]);
        addMesh(group, creaseLargeStep, creaseMat, false, [0, 0.22, 0]);
        addMesh(group, creaseQueenWaist, creaseMat, false, [0, 0.74, 0]);
        addMesh(group, queenCrownRing, collarMat, enableShadows, [0, 0.875, 0]);
        addMesh(group, queenUpperCrown, collarMat, enableShadows, [0, 1.105, 0]);
        // Deep royal crimson velvet crown cushion contrasts cleanly against the 6 outward starburst points
        addMesh(group, queenVelvetCushion, velvetMat, false, [0, 1.08, 0]);
        // 6 widely flared crown points topped with large gleaming pearls (unmistakable 6-point star silhouette!)
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const tx = Math.cos(a) * 0.242;
          const tz = Math.sin(a) * 0.242;
          const tine = addMesh(group, queenCrownTine, bodyMat, enableShadows, [tx, 1.165, tz], -a);
          tine.rotation.z = -Math.cos(a) * 0.32;
          tine.rotation.x = Math.sin(a) * 0.32;
          addMesh(group, queenPearl, collarMat, enableShadows, [
            Math.cos(a) * 0.278,
            1.255,
            Math.sin(a) * 0.278,
          ]);
        }
        // Bright clean central orb (lower & open compared to taller enclosed King crown)
        addMesh(group, queenOrb, topCapMat, enableShadows, [0, 1.175, 0]);
        addMesh(group, queenOrbBand, collarMat, false, [0, 1.175, 0]);
        hitGeo = hitQueen;
        hitCenterY = 0.53;
        break;
      }

      case 'k': {
        addMesh(group, pieceShadowLarge, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltLarge, feltMat, false, [0, 0.024, 0]);
        addMesh(group, kingBody, bodyMat, enableShadows);
        addMesh(group, collarLarge, collarMat, enableShadows, [0, 0.118, 0]);
        addMesh(group, creaseLargeStep, creaseMat, false, [0, 0.225, 0]);
        addMesh(group, creaseKingWaist, creaseMat, false, [0, 0.81, 0]);
        addMesh(group, kingNeckRing, collarMat, enableShadows, [0, 0.96, 0]);
        addMesh(group, kingCrownBand, collarMat, enableShadows, [0, 1.19, 0]);
        // Rich imperial crimson dome enclosed by 4 bold gilded arches
        addMesh(group, kingVelvetCap, velvetMat, enableShadows, [0, 1.145, 0]);
        // 4 thick Imperial Gold Crown Arches forming a bold high-contrast +/X sovereign dome from above
        for (let i = 0; i < 4; i++) {
          addMesh(group, kingCrownArch, collarMat, enableShadows, [0, 0, 0], (i / 4) * Math.PI * 2);
        }
        // Central sovereign orb + banded lotus pedestal
        addMesh(group, kingMonde, topCapMat, enableShadows, [0, 1.36, 0]);
        addMesh(group, kingMondeBand, creaseMat, false, [0, 1.36, 0]);
        addMesh(group, kingLotusCollar, collarMat, enableShadows, [0, 1.425, 0]);
        // Prominent faceted Imperial Diamond Finial (faith-neutral tallest crown crest)
        addMesh(group, kingCrownDiamond, collarMat, enableShadows, [0, 1.56, 0]);
        addMesh(group, kingDiamondBand, creaseMat, false, [0, 1.56, 0]);
        hitGeo = hitKing;
        hitCenterY = 0.58;
        break;
      }
    }

    const hitbox = new THREE.Mesh(hitGeo, hitboxMat);
    hitbox.position.set(0, hitCenterY, 0);
    hitbox.userData.isPieceHitbox = true;
    hitbox.userData.pieceType = type;
    hitbox.userData.pieceColor = color;
    group.add(hitbox);

    group.userData.pieceType = type;
    group.userData.pieceColor = color;
    return { group, hitbox };
  };


  return {
    buildPiece,
    dispose,
  };
}
