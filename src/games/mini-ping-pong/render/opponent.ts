import * as THREE from 'three';

const L1 = 0.3, L2 = 0.265; // upper arm, forearm (to the hand pivot)
const DOWN = new THREE.Vector3(0, -1, 0);

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion();

function aimNode(node: THREE.Object3D, worldDir: THREE.Vector3, parentWorldQ: THREE.Quaternion) {
  // node's rest axis is -Y (limbs hang down). Rotate it onto worldDir, express relative to the parent.
  qA.setFromUnitVectors(DOWN, worldDir);
  qB.copy(parentWorldQ).invert();
  node.quaternion.copy(qB.multiply(qA));
}

/** Rigid-part mannequin with a procedural 2-bone IK playing arm and a simple footwork bob. */
export class OpponentRig {
  readonly root = new THREE.Group();
  private n = new Map<string, THREE.Object3D>();
  private bob = 0;
  private lastX = 0;

  constructor(model: THREE.Object3D, mats: Record<string, THREE.Material>) {
    this.root.add(model);
    model.traverse((o) => {
      this.n.set(o.name, o);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = o.name;
      let m = mats.skin;
      if (name.startsWith('shirt')) m = mats.shirt;
      else if (name.startsWith('shorts') || name === 'pelvis') m = mats.shorts;
      else if (name.startsWith('shoes')) m = mats.shoes;
      else if (name.startsWith('hair')) m = mats.hair;
      else if (name === 'spine') m = mats.shirt;
      mesh.material = m;
      mesh.castShadow = true;
    });
  }

  get height() { return new THREE.Box3().setFromObject(this.root).getSize(new THREE.Vector3()).y; }

  /**
   * @param bodyX body x position, @param bodyZ distance behind the table end (negative z side)
   * @param grip world position of the playing hand, @param paddleQ world orientation of the paddle
   * @param facing +1 when the opponent looks towards +z
   * @param swing 0..1 follow-through amount for a little torso rotation
   */
  update(dt: number, bodyX: number, bodyZ: number, grip: THREE.Vector3, paddleQ: THREE.Quaternion, ballX: number, swing: number) {
    const r = this.root;
    const vx = (bodyX - this.lastX) / Math.max(dt, 1e-3);
    this.lastX = bodyX;
    r.position.set(bodyX, 0, bodyZ);
    this.bob += Math.min(Math.abs(vx), 3) * dt * 6;
    const legSwing = Math.sin(this.bob) * Math.min(Math.abs(vx) / 3, 1) * 0.5;
    const set = (name: string, x: number, y: number, z: number) => this.n.get(name)?.rotation.set(x, y, z);
    set('thigh_L', legSwing, 0, 0); set('thigh_R', -legSwing, 0, 0);
    set('shin_L', Math.max(0, -legSwing) * 0.9, 0, 0); set('shin_R', Math.max(0, legSwing) * 0.9, 0, 0);
    // face the ball, torso twists with the swing
    const yaw = THREE.MathUtils.clamp((ballX - bodyX) * 0.25, -0.5, 0.5);
    r.rotation.y = yaw * 0.5;
    const spine = this.n.get('spine');
    if (spine) spine.rotation.set(0.08 + swing * 0.12, -yaw * 0.4 + swing * 0.35, 0);
    const head = this.n.get('head');
    if (head) head.rotation.set(-0.05, yaw * 0.3, 0);
    r.updateMatrixWorld(true);

    // ---- IK for the right arm
    const sh = this.n.get('shoulder_R'), up = this.n.get('upperarm_R'), fo = this.n.get('forearm_R'), ha = this.n.get('hand_R');
    if (!sh || !up || !fo || !ha) return;
    const S = sh.getWorldPosition(tmpA.set(0, 0, 0));
    const T = tmpB.copy(grip);
    const toT = tmpC.copy(T).sub(S);
    let d = toT.length();
    const maxReach = L1 + L2 - 0.005;
    if (d > maxReach) { toT.multiplyScalar(maxReach / d); d = maxReach; T.copy(S).add(toT); }
    d = Math.max(d, 0.12);
    const dir = toT.clone().normalize();
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    // pole: elbow points down and outwards (character's right is world -x when facing +z)
    const pole = new THREE.Vector3(-0.5, -1, -0.2);
    pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const E = S.clone().add(dir.clone().multiplyScalar(a)).add(pole.multiplyScalar(h));
    const shQ = sh.getWorldQuaternion(new THREE.Quaternion());
    aimNode(up, E.clone().sub(S).normalize(), shQ);
    up.updateMatrixWorld(true);
    const upQ = up.getWorldQuaternion(new THREE.Quaternion());
    aimNode(fo, T.clone().sub(E).normalize(), upQ);
    fo.updateMatrixWorld(true);
    const foQ = fo.getWorldQuaternion(new THREE.Quaternion());
    // hand follows the paddle orientation (paddle handle runs along its -Y)
    ha.quaternion.copy(foQ.invert().multiply(paddleQ));
  }
}
