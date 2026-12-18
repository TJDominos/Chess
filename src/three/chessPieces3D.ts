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

function makeLathe(profile: Array<[number, number]>, segments = 28): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

function createKnightHeadGeometry(): THREE.ExtrudeGeometry {
  // Regal sculpted Royal Staunton warhorse silhouette in XY, extruded & centered in Z
  const s = new THREE.Shape();
  s.moveTo(-0.17, 0.0);
  s.lineTo(0.19, 0.0);
  // Proud arched chest
  s.quadraticCurveTo(0.24, 0.15, 0.15, 0.29);
  // Jawline
  s.quadraticCurveTo(0.12, 0.36, 0.26, 0.34);
  // Lower muzzle
  s.lineTo(0.35, 0.38);
  // Sculpted nose tip
  s.quadraticCurveTo(0.37, 0.45, 0.29, 0.49);
  // Bridge of nose to brow
  s.lineTo(0.12, 0.59);
  // Pointed royal ears
  s.lineTo(0.08, 0.71);
  s.lineTo(0.0, 0.64);
  s.lineTo(-0.08, 0.7);
  // Sweeping regal mane crest
  s.bezierCurveTo(-0.24, 0.6, -0.28, 0.35, -0.19, 0.14);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.044,
    bevelSize: 0.032,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.09);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single royal crown arch rib spanning from outer rim (r0, y0) up to central orb (r1, y1).
 */
function createCrownArchGeometry(
  r0: number,
  y0: number,
  rMid: number,
  yMid: number,
  r1: number,
  y1: number,
  tubeRadius: number
): THREE.TubeGeometry {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(r0, y0, 0),
    new THREE.Vector3(rMid, yMid, 0),
    new THREE.Vector3(r1, y1, 0)
  );
  return new THREE.TubeGeometry(curve, 12, tubeRadius, 8, false);
}

/**
 * Creates a sculpted 4-petal royal lotus collar sitting between the King's monde orb
 * and the faceted imperial diamond spire finial (faith-neutral sovereign crown design).
 */
function createImperialLotusCollarGeometry(): THREE.LatheGeometry {
  return makeLathe(
    [
      [0.0, 0.0],
      [0.082, 0.0],
      [0.098, 0.022],
      [0.072, 0.046],
      [0.044, 0.056],
      [0.0, 0.056],
    ],
    20
  );
}

export function createPieceGeometryCache(): PieceGeometryCache {
  const disposableGeos: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };

  const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });

  // Generous cylindrical hit volumes matched to each piece height for zero-miss 3D/2.5D clicks
  const hitPawn = track(new THREE.CylinderGeometry(0.41, 0.43, 0.86, 12));
  const hitRook = track(new THREE.CylinderGeometry(0.42, 0.44, 0.98, 12));
  const hitKnight = track(new THREE.CylinderGeometry(0.42, 0.44, 1.08, 12));
  const hitBishop = track(new THREE.CylinderGeometry(0.42, 0.44, 1.22, 12));
  const hitQueen = track(new THREE.CylinderGeometry(0.43, 0.45, 1.36, 12));
  const hitKing = track(new THREE.CylinderGeometry(0.43, 0.45, 1.54, 12));

  // Grounding contact shadow discs
  const pieceShadowSmall = track(new THREE.PlaneGeometry(0.84, 0.84));
  pieceShadowSmall.rotateX(-Math.PI / 2);
  const pieceShadowMed = track(new THREE.PlaneGeometry(0.92, 0.92));
  pieceShadowMed.rotateX(-Math.PI / 2);
  const pieceShadowLarge = track(new THREE.PlaneGeometry(0.96, 0.96));
  pieceShadowLarge.rotateX(-Math.PI / 2);

  // Dark base rim plinth pads
  const feltSmall = track(new THREE.CylinderGeometry(0.295, 0.308, 0.044, 24));
  const feltMed = track(new THREE.CylinderGeometry(0.335, 0.348, 0.046, 24));
  const feltLarge = track(new THREE.CylinderGeometry(0.365, 0.378, 0.048, 26));

  // Collars & Engraved Crease Rings
  const collarSmall = track(new THREE.TorusGeometry(0.258, 0.025, 10, 26));
  collarSmall.rotateX(Math.PI / 2);
  const collarSmallNeck = track(new THREE.TorusGeometry(0.145, 0.019, 8, 24));
  collarSmallNeck.rotateX(Math.PI / 2);
  const creaseSmallStep = track(new THREE.TorusGeometry(0.205, 0.016, 8, 24));
  creaseSmallStep.rotateX(Math.PI / 2);
  const creasePawnNeck = track(new THREE.TorusGeometry(0.115, 0.015, 8, 22));
  creasePawnNeck.rotateX(Math.PI / 2);

  const collarMed = track(new THREE.TorusGeometry(0.298, 0.027, 10, 26));
  collarMed.rotateX(Math.PI / 2);
  const collarMedUpper = track(new THREE.TorusGeometry(0.218, 0.02, 8, 24));
  collarMedUpper.rotateX(Math.PI / 2);
  const creaseMedStep = track(new THREE.TorusGeometry(0.236, 0.017, 8, 24));
  creaseMedStep.rotateX(Math.PI / 2);

  const collarLarge = track(new THREE.TorusGeometry(0.328, 0.029, 10, 28));
  collarLarge.rotateX(Math.PI / 2);
  const creaseLargeStep = track(new THREE.TorusGeometry(0.266, 0.018, 8, 26));
  creaseLargeStep.rotateX(Math.PI / 2);
  const creaseQueenWaist = track(new THREE.TorusGeometry(0.156, 0.016, 8, 24));
  creaseQueenWaist.rotateX(Math.PI / 2);
  const creaseKingWaist = track(new THREE.TorusGeometry(0.166, 0.016, 8, 24));
  creaseKingWaist.rotateX(Math.PI / 2);

  // =========================================================================
  // 1. PAWN — Turned head + equatorial engraved ring + radial carved crown medallion cap
  // =========================================================================
  const pawnBody = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.28, 0.028],
        [0.28, 0.085],
        [0.215, 0.14],
        [0.185, 0.18],
        [0.112, 0.36],
        [0.092, 0.47],
        [0.156, 0.5],
        [0.156, 0.535],
        [0.09, 0.555],
        [0.0, 0.565],
      ],
      28
    )
  );
  const pawnHead = track(new THREE.SphereGeometry(0.152, 26, 18));
  const pawnHeadBand = track(new THREE.TorusGeometry(0.151, 0.012, 8, 26));
  pawnHeadBand.rotateX(Math.PI / 2);
  const pawnTopMedallion = track(new THREE.CylinderGeometry(0.088, 0.105, 0.022, 24));
  const pawnTopRim = track(new THREE.TorusGeometry(0.094, 0.011, 8, 24));
  pawnTopRim.rotateX(Math.PI / 2);
  const pawnTopButton = track(new THREE.SphereGeometry(0.032, 14, 10));

  // =========================================================================
  // 2. ROOK — Fluted tower + recessed dark velvet turret court + 6 beveled merlons w/ gold caps
  // =========================================================================
  const rookBody = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.32, 0.028],
        [0.32, 0.095],
        [0.245, 0.16],
        [0.215, 0.21],
        [0.172, 0.6],
        [0.242, 0.68],
        [0.256, 0.77],
        [0.18, 0.77],
        [0.18, 0.69],
        [0.0, 0.69],
      ],
      28
    )
  );
  const creaseRookMid = track(new THREE.TorusGeometry(0.194, 0.015, 8, 26));
  creaseRookMid.rotateX(Math.PI / 2);
  const creaseRookTop = track(new THREE.TorusGeometry(0.258, 0.016, 8, 28));
  creaseRookTop.rotateX(Math.PI / 2);
  const rookInnerRim = track(new THREE.TorusGeometry(0.174, 0.015, 8, 24));
  rookInnerRim.rotateX(Math.PI / 2);
  const rookCourtDisc = track(new THREE.CylinderGeometry(0.172, 0.172, 0.018, 24));
  const rookCenterRosette = track(new THREE.CylinderGeometry(0.105, 0.115, 0.024, 24));
  const rookMerlon = track(new THREE.BoxGeometry(0.096, 0.125, 0.088));
  const rookMerlonCap = track(new THREE.BoxGeometry(0.102, 0.022, 0.094));

  // =========================================================================
  // 3. KNIGHT — Layered sculpted warhorse + stepped royal mane plates + twin ear accents + bridle
  // =========================================================================
  const knightBase = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.32, 0.028],
        [0.32, 0.095],
        [0.255, 0.16],
        [0.225, 0.24],
        [0.198, 0.295],
        [0.0, 0.295],
      ],
      28
    )
  );
  const knightHead = track(createKnightHeadGeometry());
  const knightBridle = track(new THREE.TorusGeometry(0.168, 0.017, 8, 22));
  knightBridle.rotateX(Math.PI / 2);
  const knightNoseBand = track(new THREE.TorusGeometry(0.096, 0.014, 8, 18));
  const knightManePlate = track(new THREE.BoxGeometry(0.072, 0.068, 0.092));
  const knightTopCrest = track(new THREE.BoxGeometry(0.052, 0.048, 0.21));
  const knightEyeStud = track(new THREE.SphereGeometry(0.025, 10, 8));
  const knightEarTrim = track(new THREE.ConeGeometry(0.028, 0.11, 6));

  // =========================================================================
  // 4. BISHOP — Fluted dome ribs + bronze-inlaid diagonal mitre cleft + tiered lotus finial
  // =========================================================================
  const bishopBody = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.32, 0.028],
        [0.32, 0.095],
        [0.245, 0.16],
        [0.205, 0.22],
        [0.132, 0.54],
        [0.112, 0.64],
        [0.192, 0.68],
        [0.192, 0.725],
        [0.128, 0.755],
        [0.198, 0.875],
        [0.15, 0.995],
        [0.068, 1.075],
        [0.0, 1.085],
      ],
      28
    )
  );
  const bishopBand = track(new THREE.TorusGeometry(0.162, 0.022, 10, 26));
  bishopBand.rotateX(Math.PI / 2);
  const bishopMitreRib = track(createCrownArchGeometry(0.192, 0.855, 0.182, 0.99, 0.055, 1.08, 0.015));
  const bishopMitreCleft = track(new THREE.BoxGeometry(0.046, 0.175, 0.37));
  const bishopCleftEdge = track(new THREE.BoxGeometry(0.058, 0.022, 0.38));
  const bishopLotusCap = track(new THREE.CylinderGeometry(0.078, 0.11, 0.036, 20));
  const bishopFinial = track(new THREE.SphereGeometry(0.064, 20, 16));
  const bishopFinialSpire = track(new THREE.ConeGeometry(0.026, 0.07, 10));

  // =========================================================================
  // 5. QUEEN — 8-tine sculpted coronet + recessed royal velvet cap + fluted rosette orb + star spire
  // =========================================================================
  const queenBody = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.35, 0.028],
        [0.35, 0.105],
        [0.27, 0.18],
        [0.228, 0.25],
        [0.15, 0.68],
        [0.13, 0.8],
        [0.222, 0.85],
        [0.222, 0.9],
        [0.158, 0.94],
        [0.246, 1.1],
        [0.185, 1.115],
        [0.165, 1.04],
        [0.0, 1.04],
      ],
      28
    )
  );
  const queenCrownRing = track(new THREE.TorusGeometry(0.198, 0.023, 10, 28));
  queenCrownRing.rotateX(Math.PI / 2);
  const queenUpperCrown = track(new THREE.TorusGeometry(0.232, 0.021, 10, 28));
  queenUpperCrown.rotateX(Math.PI / 2);
  const queenVelvetCushion = track(new THREE.CylinderGeometry(0.175, 0.165, 0.045, 24));
  const queenRosetteCap = track(new THREE.CylinderGeometry(0.145, 0.162, 0.03, 24));
  const queenCrownTine = track(new THREE.ConeGeometry(0.036, 0.115, 6));
  const queenOrb = track(new THREE.SphereGeometry(0.088, 22, 16));
  const queenOrbBand = track(new THREE.TorusGeometry(0.089, 0.012, 8, 22));
  queenOrbBand.rotateX(Math.PI / 2);
  const queenTopSpire = track(new THREE.ConeGeometry(0.034, 0.095, 8));
  const queenPearl = track(new THREE.SphereGeometry(0.036, 12, 10));

  // =========================================================================
  // 6. KING — Imperial 4-arch crown + velvet dome + banded orb + faceted diamond crown spire (faith-neutral)
  // =========================================================================
  const kingBody = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.35, 0.028],
        [0.35, 0.105],
        [0.275, 0.185],
        [0.235, 0.26],
        [0.16, 0.74],
        [0.14, 0.88],
        [0.232, 0.93],
        [0.232, 0.985],
        [0.164, 1.025],
        [0.252, 1.18],
        [0.195, 1.2],
        [0.175, 1.13],
        [0.0, 1.13],
      ],
      28
    )
  );
  const kingNeckRing = track(new THREE.TorusGeometry(0.208, 0.025, 10, 28));
  kingNeckRing.rotateX(Math.PI / 2);
  const kingCrownBand = track(new THREE.TorusGeometry(0.24, 0.023, 10, 28));
  kingCrownBand.rotateX(Math.PI / 2);
  const kingVelvetCap = track(new THREE.SphereGeometry(0.182, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const kingCrownArch = track(createCrownArchGeometry(0.23, 1.18, 0.21, 1.32, 0.05, 1.33, 0.02));
  const kingMonde = track(new THREE.SphereGeometry(0.078, 20, 14));
  const kingMondeBand = track(new THREE.TorusGeometry(0.08, 0.012, 8, 20));
  kingMondeBand.rotateX(Math.PI / 2);
  const kingLotusCollar = track(createImperialLotusCollarGeometry());
  const kingCrownDiamond = track(new THREE.OctahedronGeometry(0.088, 0));
  kingCrownDiamond.scale(0.84, 1.28, 0.84);
  kingCrownDiamond.rotateY(Math.PI / 4);
  kingCrownDiamond.computeVertexNormals();
  const kingDiamondBand = track(new THREE.TorusGeometry(0.072, 0.011, 8, 16));
  kingDiamondBand.rotateX(Math.PI / 2);
  const kingApexPearl = track(new THREE.SphereGeometry(0.032, 14, 10));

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
    let hitCenterY = 0.43;

    switch (type) {
      case 'p': {
        addMesh(group, pieceShadowSmall, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltSmall, feltMat, false, [0, 0.022, 0]);
        addMesh(group, pawnBody, bodyMat, enableShadows);
        addMesh(group, collarSmall, collarMat, enableShadows, [0, 0.098, 0]);
        addMesh(group, creaseSmallStep, creaseMat, false, [0, 0.165, 0]);
        addMesh(group, creasePawnNeck, creaseMat, false, [0, 0.455, 0]);
        addMesh(group, collarSmallNeck, collarMat, enableShadows, [0, 0.515, 0]);
        addMesh(group, pawnHead, bodyMat, enableShadows, [0, 0.65, 0]);
        // Refined overhead details on Pawn head: carved equatorial groove + radial rosette crown cap
        addMesh(group, pawnHeadBand, creaseMat, false, [0, 0.65, 0]);
        addMesh(group, pawnTopMedallion, topCapMat, enableShadows, [0, 0.785, 0]);
        addMesh(group, pawnTopRim, collarMat, false, [0, 0.788, 0]);
        addMesh(group, pawnTopButton, collarMat, enableShadows, [0, 0.806, 0]);
        hitGeo = hitPawn;
        hitCenterY = 0.43;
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
        // Recessed velvet turret courtyard + carved top rosette + inner parapet ring
        addMesh(group, rookCourtDisc, velvetMat, false, [0, 0.705, 0]);
        addMesh(group, rookCenterRosette, topCapMat, enableShadows, [0, 0.722, 0]);
        addMesh(group, rookInnerRim, collarMat, false, [0, 0.772, 0]);
        const turretRadius = 0.21;
        for (let i = 0; i < 6; i++) {
          const angle = (i / 6) * Math.PI * 2;
          const mx = Math.cos(angle) * turretRadius;
          const mz = Math.sin(angle) * turretRadius;
          addMesh(group, rookMerlon, bodyMat, enableShadows, [mx, 0.83, mz], -angle);
          addMesh(group, rookMerlonCap, collarMat, enableShadows, [mx, 0.898, mz], -angle);
        }
        hitGeo = hitRook;
        hitCenterY = 0.49;
        break;
      }

      case 'n': {
        addMesh(group, pieceShadowMed, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltMed, feltMat, false, [0, 0.023, 0]);
        addMesh(group, knightBase, bodyMat, enableShadows);
        addMesh(group, collarMed, collarMat, enableShadows, [0, 0.108, 0]);
        addMesh(group, creaseMedStep, creaseMat, false, [0, 0.205, 0]);
        addMesh(group, collarMedUpper, collarMat, enableShadows, [0, 0.275, 0]);

        const headGroup = new THREE.Group();
        headGroup.position.set(0, 0.265, 0);
        headGroup.rotation.y = isWhite ? 0 : Math.PI;
        group.add(headGroup);

        addMesh(headGroup, knightHead, bodyMat, enableShadows);
        // Sculpted metallic royal bridle & muzzle band
        addMesh(headGroup, knightBridle, collarMat, false, [0, 0.08, 0.0]);
        const noseBand = addMesh(headGroup, knightNoseBand, collarMat, false, [0, 0.42, -0.22]);
        noseBand.rotation.x = 0.78;
        // Carved overhead-visible crest along brow & top of head
        const browCrest = addMesh(headGroup, knightTopCrest, collarMat, enableShadows, [0, 0.56, -0.14]);
        browCrest.rotation.x = -0.58;
        // 5 stepped sculpted mane plates down the arched neck (looks ultra-crisp from 52°/71° above!)
        const maneSteps: Array<[number, number, number]> = [
          [0.62, 0.14, 0.42],
          [0.52, 0.2, 0.26],
          [0.41, 0.23, 0.12],
          [0.3, 0.235, 0.0],
          [0.19, 0.215, -0.14],
        ];
        for (const [my, mz, tiltX] of maneSteps) {
          const plate = addMesh(headGroup, knightManePlate, creaseMat, enableShadows, [0, my, mz]);
          plate.rotation.x = tiltX;
        }
        // Sculpted twin pointed ear trims & raised royal eyes
        for (const side of [-1, 1]) {
          const ear = addMesh(headGroup, knightEarTrim, collarMat, enableShadows, [
            side * 0.072,
            0.695,
            0.035,
          ]);
          ear.rotation.z = -side * 0.16;
          addMesh(headGroup, knightEyeStud, collarMat, false, [side * 0.106, 0.52, -0.105]);
        }
        hitGeo = hitKnight;
        hitCenterY = 0.54;
        break;
      }

      case 'b': {
        addMesh(group, pieceShadowMed, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltMed, feltMat, false, [0, 0.023, 0]);
        addMesh(group, bishopBody, bodyMat, enableShadows);
        addMesh(group, collarMed, collarMat, enableShadows, [0, 0.108, 0]);
        addMesh(group, creaseMedStep, creaseMat, false, [0, 0.205, 0]);
        addMesh(group, bishopBand, collarMat, enableShadows, [0, 0.705, 0]);
        // 6 radial fluted ribs hugging the mitre dome (reads like a carved lotus from overhead!)
        for (let i = 0; i < 6; i++) {
          addMesh(group, bishopMitreRib, creaseMat, false, [0, 0, 0], (i / 6) * Math.PI * 2);
        }
        // Classic sculpted bishop mitre diagonal cleft with inlaid bronze/gold rim
        const cleft = addMesh(group, bishopMitreCleft, creaseMat, false, [0, 0.92, 0]);
        cleft.rotation.z = 0.54;
        const cleftEdge = addMesh(group, bishopCleftEdge, collarMat, false, [0.02, 0.945, 0]);
        cleftEdge.rotation.z = 0.54;
        // Carved rosette lotus cap + orb finial + spire
        addMesh(group, bishopLotusCap, topCapMat, enableShadows, [0, 1.07, 0]);
        addMesh(group, bishopFinial, collarMat, enableShadows, [0, 1.135, 0]);
        addMesh(group, bishopFinialSpire, collarMat, enableShadows, [0, 1.21, 0]);
        hitGeo = hitBishop;
        hitCenterY = 0.61;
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
        addMesh(group, queenUpperCrown, collarMat, enableShadows, [0, 1.095, 0]);
        // Recessed royal crimson velvet crown cushion + carved rosette medallion under orb
        addMesh(group, queenVelvetCushion, velvetMat, false, [0, 1.065, 0]);
        addMesh(group, queenRosetteCap, topCapMat, enableShadows, [0, 1.1, 0]);
        // 8 sculpted crown tines tipped with gleaming pearls around the coronet perimeter
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const tx = Math.cos(a) * 0.224;
          const tz = Math.sin(a) * 0.224;
          const tine = addMesh(group, queenCrownTine, bodyMat, enableShadows, [tx, 1.135, tz], -a);
          tine.rotation.z = -Math.cos(a) * 0.18;
          tine.rotation.x = Math.sin(a) * 0.18;
          addMesh(group, queenPearl, collarMat, enableShadows, [
            Math.cos(a) * 0.238,
            1.2,
            Math.sin(a) * 0.238,
          ]);
        }
        // Central royal orb + equatorial gold band + apex star spire
        addMesh(group, queenOrb, topCapMat, enableShadows, [0, 1.185, 0]);
        addMesh(group, queenOrbBand, collarMat, false, [0, 1.185, 0]);
        addMesh(group, queenTopSpire, collarMat, enableShadows, [0, 1.305, 0]);
        hitGeo = hitQueen;
        hitCenterY = 0.68;
        break;
      }

      case 'k': {
        addMesh(group, pieceShadowLarge, materials.pieceShadowMaterial, false, [0, 0.005, 0]);
        addMesh(group, feltLarge, feltMat, false, [0, 0.024, 0]);
        addMesh(group, kingBody, bodyMat, enableShadows);
        addMesh(group, collarLarge, collarMat, enableShadows, [0, 0.118, 0]);
        addMesh(group, creaseLargeStep, creaseMat, false, [0, 0.225, 0]);
        addMesh(group, creaseKingWaist, creaseMat, false, [0, 0.81, 0]);
        addMesh(group, kingNeckRing, collarMat, enableShadows, [0, 0.955, 0]);
        addMesh(group, kingCrownBand, collarMat, enableShadows, [0, 1.18, 0]);
        // Recessed velvet royal crown dome inside the imperial arches
        addMesh(group, kingVelvetCap, velvetMat, enableShadows, [0, 1.135, 0]);
        // 4 curved Imperial Crown Arches converging to the central monde (iconic overhead silhouette!)
        for (let i = 0; i < 4; i++) {
          addMesh(group, kingCrownArch, collarMat, enableShadows, [0, 0, 0], (i / 4) * Math.PI * 2);
        }
        // Central royal orb + equatorial band
        addMesh(group, kingMonde, topCapMat, enableShadows, [0, 1.33, 0]);
        addMesh(group, kingMondeBand, collarMat, false, [0, 1.33, 0]);
        // Faith-neutral Imperial Diamond-Spire Crown Finial (lotus pedestal + faceted diamond + apex pearl)
        addMesh(group, kingLotusCollar, collarMat, enableShadows, [0, 1.385, 0]);
        addMesh(group, kingCrownDiamond, collarMat, enableShadows, [0, 1.495, 0]);
        addMesh(group, kingDiamondBand, creaseMat, false, [0, 1.495, 0]);
        addMesh(group, kingApexPearl, topCapMat, enableShadows, [0, 1.608, 0]);
        hitGeo = hitKing;
        hitCenterY = 0.77;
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
    dispose: () => {
      hitboxMat.dispose();
      for (const g of disposableGeos) {
        g.dispose();
      }
    },
  };
}
