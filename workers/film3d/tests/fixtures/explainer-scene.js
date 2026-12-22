// A small original scene for tests: a disc rolls across a paper floor while each shot's line is set in type.
import * as THREE from 'three';
import { ExplainerStage } from '/core/runtime/stage.js';
import { clamp, Easing } from '/core/runtime/motion.js';

const film = window.FILM;
const st = new ExplainerStage({ id: 'fixture', title: film.title, captions: film.captions, bg: '#F3EEE4' });
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(st.W, st.H, false);
renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
st.glContainer.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#F3EEE4');
const camera = new THREE.PerspectiveCamera(38, st.W / st.H, 0.1, 100);
scene.add(new THREE.HemisphereLight('#ffffff', '#b9a88f', 2.2));
const sun = new THREE.DirectionalLight('#fff2d8', 2.4);
sun.position.set(3, 6, 4);
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: '#E6DCCB' }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.3, 48), new THREE.MeshStandardMaterial({ color: '#C8442F', roughness: 0.5 }));
disc.rotation.x = Math.PI / 2;
scene.add(disc);

st.start((t, s) => {
  const shot = film.shots.findIndex((x) => t >= x.start && t < x.end);
  const i = shot < 0 ? film.shots.length - 1 : shot;
  const k = clamp((t - film.shots[i].start) / (film.shots[i].end - film.shots[i].start), 0, 1);
  disc.position.set(-1.6 + 3.2 * Easing.easeInOutCubic(k), 0.9, 0);
  disc.rotation.y = -t * 2;
  camera.position.set(Math.sin(i) * 1.5, 4 + i * 0.2, 13);
  camera.lookAt(0, 0.8, 0);
  renderer.render(scene, camera);
  s.drawText(film.shots[i].beat, s.safe.left, s.safe.top + 40, { size: 64, weight: 800, color: '#1F1B16' });
  s.drawCaptions(t);
});
