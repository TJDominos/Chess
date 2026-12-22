import * as THREE from 'three';
import type { ChessColor } from '../shared/types';
import { createBoardSceneRig } from './boardSceneBuilder';
import { createBoardSyncHandlers } from './boardPiecesSync';
import {
  computeIsMobile25D,
  getLockedCameraPosition,
  squareToWorld,
  type CameraLerpAnim,
  type ScenePropsSnapshot,
} from './boardSceneHelpers';

export interface ChessBoardRuntimeHandle {
  syncBoardPieces: () => void;
  syncOverlays: () => void;
  syncCameraTarget: () => void;
  clearHover: () => void;
  dispose: () => void;
}

export function mountChessBoardRuntime(
  container: HTMLDivElement,
  getProps: () => ScenePropsSnapshot,
  onSquareSelect: (sq: string, isPointerUpDrag?: boolean) => void
): ChessBoardRuntimeHandle | null {
  const initialSnap = getProps();
  const rig = createBoardSceneRig(container, initialSnap);
  if (!rig) return null;

  const {
    renderer,
    scene,
    camera,
    cameraTarget,
    squareProxies,
    hoverMesh,
    piecesGroup,
    capturedGroup,
    isSoftwareGl,
  } = rig;

  let isMobile25D = rig.initialIsMobile25D;
  let cameraLerp: CameraLerpAnim | null = null;
  let lastOrientation = initialSnap.orientation;

  let rafId = 0;
  let softTimerId = 0;
  let renderBusy = false;
  let dirty = true;
  let disposed = false;

  const requestRender = () => {
    if (disposed) return;
    dirty = true;
    if (!rafId && !renderBusy) {
      rafId = window.requestAnimationFrame(tickFrame);
    }
  };

  const scheduleAfterSoftDraw = (onDone: () => void) => {
    const finishSoft = () => {
      softTimerId = 0;
      if (!disposed) onDone();
    };
    const gl2 = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl2.fenceSync === 'function') {
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        gl2.flush();
        const poll = () => {
          softTimerId = 0;
          if (disposed) {
            gl2.deleteSync(sync);
            return;
          }
          const status = gl2.clientWaitSync(sync, 0, 0);
          if (status === gl2.TIMEOUT_EXPIRED) {
            softTimerId = window.setTimeout(poll, 8);
            return;
          }
          gl2.deleteSync(sync);
          softTimerId = window.setTimeout(finishSoft, 40);
        };
        softTimerId = window.setTimeout(poll, 4);
        return;
      }
    }
    gl2.finish();
    softTimerId = window.setTimeout(finishSoft, 40);
  };

  const boardSync = createBoardSyncHandlers(rig, getProps, requestRender);
  boardSync.syncBoardPieces();

  const syncCameraTarget = () => {
    const snap = getProps();
    if (snap.orientation !== lastOrientation) {
      lastOrientation = snap.orientation;
      const endPos = getLockedCameraPosition(
        snap.orientation,
        isMobile25D,
        camera.fov,
        camera.aspect
      );
      cameraLerp = {
        startPos: camera.position.clone(),
        endPos,
        startTime: performance.now(),
        durationMs: 360,
      };
      requestRender();
    }
  };

  const clearHover = () => {
    if (hoverMesh.visible) {
      hoverMesh.visible = false;
      renderer.domElement.style.cursor = 'default';
      requestRender();
    }
  };

  // Two-Stage Priority Raycasting (Zero-Miss Piece Hitboxes + Floor Plane)
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let pointerDownSquare: string | null = null;
  let lastHoverTime = 0;

  const pickSmartSquare = (e: PointerEvent): string | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    const snap = getProps();
    const pieceHits = raycaster.intersectObjects(boardSync.getActiveHitboxes(), false);
    const floorHits = raycaster.intersectObjects(squareProxies, false);

    const floorSq =
      floorHits.length > 0 && typeof floorHits[0].object.userData.square === 'string'
        ? (floorHits[0].object.userData.square as string)
        : null;

    const hitPieces = pieceHits
      .map((h) => ({
        square: h.object.userData.square as string | undefined,
        color: h.object.userData.pieceColor as ChessColor | undefined,
      }))
      .filter((p): p is { square: string; color: ChessColor } => Boolean(p.square && p.color));

    const closestPiece = hitPieces[0] ?? null;

    if (snap.selectedSquare && snap.legalTargets.length > 0) {
      const legalSet = new Set(snap.legalTargets.map((t) => t.to));
      const captureSet = new Set(
        snap.legalTargets.filter((t) => t.isCapture).map((t) => t.to)
      );

      const legalCapturedPiece = hitPieces.find((p) => captureSet.has(p.square));
      if (legalCapturedPiece) return legalCapturedPiece.square;

      if (floorSq && legalSet.has(floorSq)) return floorSq;

      const allowedColor = snap.playerColor ?? snap.turn;
      const friendlyPiece = hitPieces.find((p) => p.color === allowedColor);
      if (friendlyPiece) return friendlyPiece.square;

      return floorSq ?? closestPiece?.square ?? null;
    }

    if (closestPiece) {
      const allowedColor = snap.playerColor ?? snap.turn;
      const friendlyPiece = hitPieces.find((p) => p.color === allowedColor);
      if (friendlyPiece) return friendlyPiece.square;
      return closestPiece.square;
    }

    return floorSq;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const sq = pickSmartSquare(e);
    pointerDownSquare = sq;
    if (sq) {
      onSquareSelect(sq, false);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!pointerDownSquare) return;
    const startSq = pointerDownSquare;
    pointerDownSquare = null;
    const endSq = pickSmartSquare(e);
    if (endSq && endSq !== startSq) {
      onSquareSelect(endSq, true);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const snap = getProps();
    if (!snap.canInteract || snap.countdownActive || snap.idlePromptMode) {
      if (hoverMesh.visible) {
        hoverMesh.visible = false;
        renderer.domElement.style.cursor = snap.idlePromptMode ? 'pointer' : 'default';
        requestRender();
      }
      return;
    }

    const now = performance.now();
    if (now - lastHoverTime < 50) return;
    lastHoverTime = now;

    const sq = pickSmartSquare(e);
    if (sq) {
      const p = squareToWorld(sq);
      if (
        !hoverMesh.visible ||
        Math.abs(hoverMesh.position.x - p.x) > 0.01 ||
        Math.abs(hoverMesh.position.z - p.z) > 0.01
      ) {
        hoverMesh.position.set(p.x, 0.016, p.z);
        hoverMesh.visible = true;
        renderer.domElement.style.cursor = 'pointer';
        requestRender();
      }
    } else if (hoverMesh.visible) {
      hoverMesh.visible = false;
      renderer.domElement.style.cursor = 'default';
      requestRender();
    }
  };

  const onPointerLeave = () => {
    pointerDownSquare = null;
    clearHover();
  };

  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    renderBusy = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (softTimerId) {
      window.clearTimeout(softTimerId);
      softTimerId = 0;
    }
  };
  const onContextRestored = () => requestRender();
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  const resizeObserver = new ResizeObserver((entries) => {
    if (disposed) return;
    for (const entry of entries) {
      const w = Math.max(Math.floor(entry.contentRect.width), 1);
      const h = Math.max(Math.floor(entry.contentRect.height), 1);
      isMobile25D = computeIsMobile25D(w);
      camera.fov = isMobile25D ? 34 : 36;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);

      const snap = getProps();
      const fittedPos = getLockedCameraPosition(
        snap.orientation,
        isMobile25D,
        camera.fov,
        camera.aspect
      );
      cameraLerp = null;
      camera.position.copy(fittedPos);
      camera.lookAt(cameraTarget);
      renderer.render(scene, camera);
    }
  });
  resizeObserver.observe(container);

  function tickFrame() {
    rafId = 0;
    if (disposed) return;

    const now = performance.now();
    let keepAnimating = false;
    let frameChanged = false;

    const { moveAnims, captureAnims } = boardSync;

    for (let i = moveAnims.length - 1; i >= 0; i--) {
      const anim = moveAnims[i];
      const rawT = Math.min(1, (now - anim.startTime) / anim.durationMs);
      const eased = 1 - Math.pow(1 - rawT, 3);
      anim.group.position.x = THREE.MathUtils.lerp(anim.from.x, anim.to.x, eased);
      anim.group.position.z = THREE.MathUtils.lerp(anim.from.z, anim.to.z, eased);
      anim.group.position.y = Math.sin(rawT * Math.PI) * anim.arcHeight;
      frameChanged = true;

      if (rawT >= 1) {
        anim.group.position.copy(anim.to);
        anim.group.position.y = 0;
        moveAnims.splice(i, 1);
      } else {
        keepAnimating = true;
      }
    }

    for (let i = captureAnims.length - 1; i >= 0; i--) {
      const cap = captureAnims[i];
      const rawT = Math.min(1, (now - cap.startTime) / cap.durationMs);
      const eased = 1 - Math.pow(1 - rawT, 3);
      const s = THREE.MathUtils.lerp(1, cap.targetScale, eased);
      cap.group.scale.setScalar(s);
      cap.group.position.x = THREE.MathUtils.lerp(cap.startPos.x, cap.endPos.x, eased);
      cap.group.position.z = THREE.MathUtils.lerp(cap.startPos.z, cap.endPos.z, eased);
      const baseY = THREE.MathUtils.lerp(cap.startPos.y, cap.endPos.y, eased);
      cap.group.position.y = baseY + Math.sin(rawT * Math.PI) * cap.arcHeight;
      frameChanged = true;
      if (rawT >= 1) {
        piecesGroup.remove(cap.group);
        if (cap.keepOnTray) {
          cap.group.position.copy(cap.endPos);
          cap.group.scale.setScalar(cap.targetScale);
          capturedGroup.add(cap.group);
        }
        captureAnims.splice(i, 1);
      } else {
        keepAnimating = true;
      }
    }

    if (cameraLerp) {
      const rawT = Math.min(1, (now - cameraLerp.startTime) / cameraLerp.durationMs);
      const eased = 1 - Math.pow(1 - rawT, 3);
      const sSph = new THREE.Spherical().setFromVector3(cameraLerp.startPos);
      const eSph = new THREE.Spherical().setFromVector3(cameraLerp.endPos);
      let dTheta = eSph.theta - sSph.theta;
      if (dTheta > Math.PI) dTheta -= Math.PI * 2;
      if (dTheta < -Math.PI) dTheta += Math.PI * 2;
      const curSph = new THREE.Spherical(
        THREE.MathUtils.lerp(sSph.radius, eSph.radius, eased),
        THREE.MathUtils.lerp(sSph.phi, eSph.phi, eased),
        sSph.theta + dTheta * eased
      );
      camera.position.setFromSpherical(curSph);
      camera.lookAt(cameraTarget);
      frameChanged = true;

      if (rawT >= 1) {
        camera.position.copy(cameraLerp.endPos);
        camera.lookAt(cameraTarget);
        cameraLerp = null;
      } else {
        keepAnimating = true;
      }
    }

    if (dirty || keepAnimating || frameChanged) {
      dirty = false;
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        renderBusy = true;
        scheduleAfterSoftDraw(() => {
          renderBusy = false;
          if (!disposed && (keepAnimating || dirty)) {
            tickFrame();
          }
        });
      } else if (!disposed && (keepAnimating || dirty) && !rafId) {
        rafId = window.requestAnimationFrame(tickFrame);
      }
    }
  }

  requestRender();

  return {
    syncBoardPieces: boardSync.syncBoardPieces,
    syncOverlays: () => boardSync.syncOverlays(false),
    syncCameraTarget,
    clearHover,
    dispose: () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (softTimerId) window.clearTimeout(softTimerId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      boardSync.dispose();
      rig.dispose();
    },
  };
}
