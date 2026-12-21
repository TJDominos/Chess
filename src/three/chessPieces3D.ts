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
  // Bold, unmistakable Royal Staunton warhorse silhouette in XY (extruded & centered in Z)
  const s = new THREE.Shape();
  s.moveTo(-0.18, 0.0);
  s.lineTo(0.2, 0.0);
  // Proud arched chest
  s.quadraticCurveTo(0.25, 0.16, 0.15, 0.3);
  // Clean undercut throat & jawline
  s.quadraticCurveTo(0.11, 0.38, 0.25, 0.34);
  // Prominent projecting muzzle & snout
  s.lineTo(0.41, 0.39);
  s.quadraticCurveTo(0.44, 0.48, 0.34, 0.54);
  // Crisp nasal bridge to forehead
  s.lineTo(0.13, 0.64);
  // Tall pointed twin-notch ears
  s.lineTo(0.08, 0.79);
  s.lineTo(-0.01, 0.68);
  s.lineTo(-0.1, 0.77);
  // Sweeping bold curved mane
  s.bezierCurveTo(-0.3, 0.66, -0.33, 0.36, -0.21, 0.14);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.034,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.1);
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
 * Creates a sculpted royal lotus collar sitting between the King's monde orb
 * and the prominent faceted imperial diamond finial (faith-neutral sovereign crown design).
 */
function createImperialLotusCollarGeometry(): THREE.LatheGeometry {
  return makeLathe(
    [
      [0.0, 0.0],
      [0.095, 0.0],
      [0.115, 0.024],
      [0.085, 0.05],
      [0.052, 0.062],
      [0.0, 0.062],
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
  const hitPawn = track(new THREE.CylinderGeometry(0.41, 0.43, 0.84, 12));
  const hitRook = track(new THREE.CylinderGeometry(0.42, 0.44, 1.0, 12));
  const hitKnight = track(new THREE.CylinderGeometry(0.42, 0.44, 1.12, 12));
  const hitBishop = track(new THREE.CylinderGeometry(0.42, 0.44, 1.24, 12));
  const hitQueen = track(new THREE.CylinderGeometry(0.43, 0.45, 1.38, 12));
  const hitKing = track(new THREE.CylinderGeometry(0.43, 0.45, 1.62, 12));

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
  const collarSmallNeck = track(new THREE.TorusGeometry(0.15, 0.02, 8, 24));
  collarSmallNeck.rotateX(Math.PI / 2);
  const creaseSmallStep = track(new THREE.TorusGeometry(0.205, 0.016, 8, 24));
  creaseSmallStep.rotateX(Math.PI / 2);
  const creasePawnNeck = track(new THREE.TorusGeometry(0.118, 0.016, 8, 22));
  creasePawnNeck.rotateX(Math.PI / 2);

  const collarMed = track(new THREE.TorusGeometry(0.298, 0.027, 10, 26));
  collarMed.rotateX(Math.PI / 2);
  const collarMedUpper = track(new THREE.TorusGeometry(0.222, 0.022, 8, 24));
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
  // 1. PAWN — Clean, modest, unmistakable smooth round head (zero top clutter)
  // =========================================================================
  const pawnBody = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.275, 0.028],
        [0.275, 0.085],
        [0.21, 0.14],
        [0.18, 0.18],
        [0.11, 0.36],
        [0.09, 0.47],
        [0.156, 0.5],
        [0.156, 0.535],
        [0.088, 0.555],
        [0.0, 0.565],
      ],
      28
    )
  );
  const pawnHead = track(new THREE.SphereGeometry(0.145, 26, 18));

  // =========================================================================
  // 2. ROOK — Bold 4-battlement castle fortress tower + deep dark recessed courtyard
  // =========================================================================
  const rookBody = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.32, 0.028],
        [0.32, 0.095],
        [0.245, 0.16],
        [0.215, 0.21],
        [0.175, 0.59],
        [0.258, 0.67],
        [0.272, 0.77],
        [0.188, 0.77],
        [0.188, 0.68],
        [0.0, 0.68],
      ],
      28
    )
  );
  const creaseRookMid = track(new THREE.TorusGeometry(0.196, 0.016, 8, 26));
  creaseRookMid.rotateX(Math.PI / 2);
  const creaseRookTop = track(new THREE.TorusGeometry(0.272, 0.018, 8, 28));
  creaseRookTop.rotateX(Math.PI / 2);
  const rookInnerRim = track(new THREE.TorusGeometry(0.186, 0.016, 8, 24));
  rookInnerRim.rotateX(Math.PI / 2);
  const rookCourtDisc = track(new THREE.CylinderGeometry(0.186, 0.186, 0.02, 24));
  // 4 chunky, wide castle merlons with wide dark gaps between them -> unmistakable castle silhouette from above
  const rookMerlon = track(new THREE.BoxGeometry(0.175, 0.175, 0.115));
  const rookMerlonCap = track(new THREE.BoxGeometry(0.184, 0.032, 0.124));

  // =========================================================================
  // 3. KNIGHT — Three-quarter turned warhorse profile + bold snout + twin ears + dark/gold mane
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
  const knightBridle = track(new THREE.TorusGeometry(0.188, 0.022, 8, 22));
  knightBridle.rotateX(Math.PI / 2);
  // Wide oval muzzle strap that wraps cleanly OUTSIDE the beveled snout (width 0.296 -> 0.324)
  const knightNoseBand = track(new THREE.BoxGeometry(0.324, 0.044, 0.068));
  // Proud dorsal mane crest segments & nasal bridge blaze visible from 52°–71° overhead
  const knightManePlate = track(new THREE.BoxGeometry(0.112, 0.072, 0.125));
  const knightTopCrest = track(new THREE.BoxGeometry(0.088, 0.048, 0.26));
  const knightEyeStud = track(new THREE.SphereGeometry(0.036, 10, 8));
  const knightEarTrim = track(new THREE.ConeGeometry(0.044, 0.15, 6));
  const knightCheekRein = track(new THREE.BoxGeometry(0.318, 0.028, 0.24));

  // =========================================================================
  // 4. BISHOP — Smooth pointed mitre dome + bold wide high-contrast diagonal cleft + large top orb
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
        [0.114, 0.64],
        [0.196, 0.68],
        [0.196, 0.725],
        [0.132, 0.755],
        [0.218, 0.885],
        [0.165, 1.015],
        [0.072, 1.1],
        [0.0, 1.11],
      ],
      28
    )
  );
  const bishopBand = track(new THREE.TorusGeometry(0.172, 0.024, 10, 26));
  bishopBand.rotateX(Math.PI / 2);
  // Deep, unmistakable diagonal mitre slash sitting cleanly flush inside the smooth dome
  const bishopMitreCleft = track(new THREE.BoxGeometry(0.076, 0.21, 0.35));
  const bishopCleftEdge = track(new THREE.BoxGeometry(0.092, 0.026, 0.36));
  const bishopLotusCap = track(new THREE.CylinderGeometry(0.088, 0.116, 0.034, 20));
  const bishopFinial = track(new THREE.SphereGeometry(0.084, 22, 16));

  // =========================================================================
  // 5. QUEEN — Wide flared 6-point starburst coronet + 6 big gleaming pearls + crimson velvet dish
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
        [0.224, 0.85],
        [0.224, 0.9],
        [0.16, 0.94],
        [0.262, 1.11],
        [0.2, 1.125],
        [0.18, 1.045],
        [0.0, 1.045],
      ],
      28
    )
  );
  const queenCrownRing = track(new THREE.TorusGeometry(0.2, 0.024, 10, 28));
  queenCrownRing.rotateX(Math.PI / 2);
  const queenUpperCrown = track(new THREE.TorusGeometry(0.246, 0.024, 10, 28));
  queenUpperCrown.rotateX(Math.PI / 2);
  const queenVelvetCushion = track(new THREE.CylinderGeometry(0.194, 0.18, 0.05, 24));
  // 6 bold, widely flared starburst crown points crowned with large gleaming pearls
  const queenCrownTine = track(new THREE.ConeGeometry(0.056, 0.185, 6));
  const queenPearl = track(new THREE.SphereGeometry(0.056, 14, 12));
  const queenOrb = track(new THREE.SphereGeometry(0.098, 22, 16));
  const queenOrbBand = track(new THREE.TorusGeometry(0.1, 0.015, 8, 22));
  queenOrbBand.rotateX(Math.PI / 2);

  // =========================================================================
  // 6. KING — Tallest Imperial 4-arch crown + rich crimson velvet dome + prominent faceted diamond finial
  // =========================================================================
  const kingBody = track(
    makeLathe(
      [
        [0.0, 0.028],
        [0.355, 0.028],
        [0.355, 0.105],
        [0.278, 0.185],
        [0.238, 0.26],
        [0.162, 0.75],
        [0.142, 0.89],
        [0.236, 0.94],
        [0.236, 0.995],
        [0.168, 1.035],
        [0.264, 1.19],
        [0.208, 1.21],
        [0.188, 1.135],
        [0.0, 1.135],
      ],
      28
    )
  );
  const kingNeckRing = track(new THREE.TorusGeometry(0.212, 0.026, 10, 28));
  kingNeckRing.rotateX(Math.PI / 2);
  const kingCrownBand = track(new THREE.TorusGeometry(0.254, 0.028, 10, 28));
  kingCrownBand.rotateX(Math.PI / 2);
  const kingVelvetCap = track(new THREE.SphereGeometry(0.208, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56));
  // Thick, unmistakable 4-way imperial gold crown arches forming a bold gilded cross-dome from above
  const kingCrownArch = track(createCrownArchGeometry(0.246, 1.19, 0.228, 1.35, 0.055, 1.36, 0.036));
  const kingMonde = track(new THREE.SphereGeometry(0.088, 20, 14));
  const kingMondeBand = track(new THREE.TorusGeometry(0.092, 0.015, 8, 20));
  kingMondeBand.rotateX(Math.PI / 2);
  const kingLotusCollar = track(createImperialLotusCollarGeometry());
  // Prominent, high-visibility faceted imperial diamond finial on the tallest sovereign piece
  const kingCrownDiamond = track(new THREE.OctahedronGeometry(0.118, 0));
  kingCrownDiamond.scale(0.96, 1.36, 0.96);
  kingCrownDiamond.rotateY(Math.PI / 4);
  kingCrownDiamond.computeVertexNormals();
  const kingDiamondBand = track(new THREE.TorusGeometry(0.106, 0.015, 8, 16));
  kingDiamondBand.rotateX(Math.PI / 2);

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
        hitCenterY = 0.42;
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
        hitCenterY = 0.5;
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
        hitCenterY = 0.56;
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
        hitCenterY = 0.62;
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
        hitCenterY = 0.69;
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
        hitCenterY = 0.81;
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
