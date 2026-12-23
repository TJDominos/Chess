import * as THREE from 'three';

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


export function createPieceGeometryBag() {
  const disposableGeos: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };

  const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });

  // Tapered hit volumes matched to each piece silhouette so tall crowns do not occlude behind squares
  const hitPawn = track(new THREE.CylinderGeometry(0.24, 0.34, 0.74, 12));
  const hitRook = track(new THREE.CylinderGeometry(0.24, 0.36, 0.84, 12));
  const hitKnight = track(new THREE.CylinderGeometry(0.22, 0.36, 0.92, 12));
  const hitBishop = track(new THREE.CylinderGeometry(0.2, 0.36, 0.96, 12));
  const hitQueen = track(new THREE.CylinderGeometry(0.2, 0.37, 1.06, 12));
  const hitKing = track(new THREE.CylinderGeometry(0.2, 0.38, 1.16, 12));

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


  return {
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
    dispose: () => {
      hitboxMat.dispose();
      for (const g of disposableGeos) {
        g.dispose();
      }
    },
  };
}
