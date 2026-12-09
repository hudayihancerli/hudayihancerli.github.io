const sceneContainer = document.getElementById('scene');
const home = document.getElementById('home');
const startButton = document.getElementById('startButton');
const hud = document.getElementById('hud');
const controls = document.getElementById('controls');
const loading = document.getElementById('loading');
const hint = document.getElementById('hint');
const scoreLabel = document.getElementById('score');
const holdingLabel = document.getElementById('holding');
const locationLabel = document.getElementById('locationName');

const SAVE_KEY = 'istanbul-city-game';
const WORLD_LIMIT_X = 64;
const WORLD_LIMIT_Z = 52;
const PLAYER_SPEED = 8;
const PLAYER_RADIUS = 0.52;
const GRAVITY = 25;
const JUMP_SPEED = 11;
const ARROW_KEYS = { ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd' };
const ITEM_TYPES = [
    { name: 'Simit', color: 0xe7a941, shape: 'torus' },
    { name: 'Lale', color: 0xf17874, shape: 'flower' },
    { name: 'Martı', color: 0xf0f0dd, shape: 'diamond' },
    { name: 'Nazar boncuğu', color: 0x54c4cf, shape: 'sphere' }
];
const itemSpots = [
    [-4, 5], [7, 8], [-9, 14], [12, -5], [-18, 3], [21, 4],
    [6, -18], [31, -8], [-4, -27], [28, 27], [-40, 4], [41, 15]
];
const neighborhoods = [
    { name: 'Galata', x: -12, z: -13 },
    { name: 'Eminönü', x: 2, z: 22 },
    { name: 'Beşiktaş', x: 27, z: -18 },
    { name: 'Üsküdar', x: 36, z: 26 }
];

const keys = { w: false, a: false, s: false, d: false };
const player = { x: 0, z: 0, y: 0, velocityY: 0, grounded: true, facing: 0 };
const buildings = [];
const buildingInstances = [];
const collectibles = [];
const windowPositions = [];
const collectedIds = new Set();
let heldItem = null;
let savedHoldingId = null;
let scene, camera, renderer, playerModel, playerShadow, clock;
let running = false;
let saveTimer = 0;
let hintTimer = 0;
let lastLocation = '';
let lastFrameTime = null;
let slowFrameCount = 0;
let lowResolution = false;

loadSavedGame();

startButton.addEventListener('click', startGame);
window.addEventListener('resize', resizeRenderer);
window.addEventListener('blur', clearKeys);
window.addEventListener('beforeunload', saveGame);
initializePreview();

document.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    const movementKey = key in keys ? key : ARROW_KEYS[event.code];
    if (movementKey) {
        keys[movementKey] = true;
        event.preventDefault();
    }

    if (event.code === 'Space' && !event.repeat) {
        event.preventDefault();
        jump();
    } else if (key === 'q' && !event.repeat && running) {
        pickUpItem();
    } else if (key === 'e' && !event.repeat && running) {
        dropItem();
    }
});

document.addEventListener('keyup', (event) => {
    const key = event.key.toLowerCase();
    const movementKey = key in keys ? key : ARROW_KEYS[event.code];
    if (movementKey) keys[movementKey] = false;
});

document.querySelectorAll('[data-key]').forEach((button) => {
    const key = button.dataset.key;
    const press = (event) => {
        event.preventDefault();
        if (key === 'jump') jump();
        else keys[key] = true;
    };
    const release = (event) => {
        event.preventDefault();
        if (key !== 'jump') keys[key] = false;
    };

    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointerleave', release);
    button.addEventListener('pointercancel', release);
});

function loadSavedGame() {
    try {
        const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
        if (!saved) return;
        if (Number.isFinite(saved.x) && Math.abs(saved.x) < WORLD_LIMIT_X) player.x = saved.x;
        if (Number.isFinite(saved.z) && Math.abs(saved.z) < WORLD_LIMIT_Z) player.z = saved.z;
        if (Array.isArray(saved.collected)) {
            saved.collected.filter((id) => Number.isInteger(id) && id >= 0 && id < itemSpots.length)
                .forEach((id) => collectedIds.add(id));
        }
        if (Number.isInteger(saved.holdingId) && saved.holdingId >= 0 && saved.holdingId < itemSpots.length) {
            savedHoldingId = saved.holdingId;
            collectedIds.add(savedHoldingId);
        }
    } catch (error) {
        console.warn('Oyun kaydı okunamadı.', error);
    }
}

function saveGame() {
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({
            x: player.x,
            z: player.z,
            collected: [...collectedIds],
            holdingId: heldItem ? heldItem.id : null
        }));
    } catch (error) {
        console.warn('Oyun kaydı saklanamadı.', error);
    }
}

function startGame() {
    if (running) return;
    if (!window.THREE) {
        loading.textContent = '3D oyun motoru yüklenemedi. İnternet bağlantını kontrol et.';
        return;
    }
    if (!renderer) {
        loading.textContent = 'Şehir yüklenemedi. Sayfayı yenileyip tekrar dene.';
        return;
    }

    try {
        home.hidden = true;
        hud.hidden = false;
        controls.hidden = false;
        loading.hidden = true;
        running = true;
        clock = new THREE.Clock();
        updateScore();
        holdingLabel.textContent = heldItem ? heldItem.name : 'Boş';
        showHint('W A S D ile hareket et · SPACE ile zıpla · Q al · E bırak', 4200);
        requestAnimationFrame(gameLoop);
    } catch (error) {
        console.error('Oyun başlatılamadı.', error);
        loading.textContent = 'Şehir yüklenemedi. Sayfayı yenileyip tekrar dene.';
        loading.hidden = false;
    }
}

function initializePreview() {
    if (!window.THREE) {
        loading.textContent = '3D oyun motoru yüklenemedi.';
        return;
    }
    try {
        createWorld();
        loading.hidden = true;
        requestAnimationFrame(renderPreview);
    } catch (error) {
        console.error('Şehir önizlemesi yüklenemedi.', error);
        loading.textContent = 'Şehir yüklenemedi. Sayfayı yenileyip tekrar dene.';
    }
}

function renderPreview(timestamp) {
    if (running || !renderer) return;
    adaptRenderingQuality(timestamp);
    renderer.render(scene, camera);
    requestAnimationFrame(renderPreview);
}

function createWorld() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9dcbd0);
    scene.fog = new THREE.Fog(0x9dcbd0, 68, 165);

    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 240);
    camera.position.set(player.x + 17, 24, player.z + 27);
    camera.lookAt(player.x, 0, player.z);

    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = false;
    sceneContainer.replaceChildren(renderer.domElement);

    const hemisphere = new THREE.HemisphereLight(0xe4f6ed, 0x736957, 2.1);
    scene.add(hemisphere);
    const sunlight = new THREE.DirectionalLight(0xffedcc, 3.2);
    sunlight.position.set(-38, 68, 34);
    scene.add(sunlight);

    addGround();
    addRoads();
    addBosphorus();
    buildCity();
    addLandmarks();
    addNeighborhoodSigns();
    addCollectibles();
    addPlayer();
    updateLocation();
}

function addGround() {
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(150, 128),
        new THREE.MeshStandardMaterial({ color: 0xa2ad78, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.13;
    ground.receiveShadow = true;
    scene.add(ground);

}

function addRoads() {
    const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x787c77, roughness: 0.92 });
    const lineMaterial = new THREE.MeshStandardMaterial({ color: 0xd4c38e, roughness: 1 });
    const verticalRoads = [];
    const verticalLines = [];
    const horizontalRoads = [];
    const horizontalLines = [];
    for (let x = -60; x <= 60; x += 12) {
        verticalRoads.push({ x, y: -0.01, z: 0, scale: [4.4, 0.025, 112] });
        verticalLines.push({ x: x + 1.55, y: 0.005, z: 0, scale: [0.09, 0.03, 112] });
    }
    for (let z = -48; z <= 48; z += 12) {
        horizontalRoads.push({ x: 0, y: -0.005, z, scale: [132, 0.025, 4.4] });
        horizontalLines.push({ x: 0, y: 0.01, z: z + 1.55, scale: [132, 0.03, 0.09] });
    }
    addInstancedBoxes(new THREE.BoxGeometry(1, 1, 1), roadMaterial, verticalRoads);
    addInstancedBoxes(new THREE.BoxGeometry(1, 1, 1), lineMaterial, verticalLines);
    addInstancedBoxes(new THREE.BoxGeometry(1, 1, 1), roadMaterial, horizontalRoads);
    addInstancedBoxes(new THREE.BoxGeometry(1, 1, 1), lineMaterial, horizontalLines);
}

function addInstancedBoxes(geometry, material, placements) {
    const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
    const transform = new THREE.Object3D();
    placements.forEach((placement, index) => {
        transform.position.set(placement.x, placement.y, placement.z);
        transform.scale.set(...placement.scale);
        transform.updateMatrix();
        mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
    return mesh;
}

function addBosphorus() {
    const water = new THREE.Mesh(
        new THREE.PlaneGeometry(13, 124),
        new THREE.MeshStandardMaterial({ color: 0x4c9fa9, roughness: 0.32, metalness: 0.12 })
    );
    water.rotation.set(-Math.PI / 2, 0, 0);
    water.rotation.y = 0.15;
    water.position.set(-27, -0.035, 0);
    water.receiveShadow = true;
    scene.add(water);

    const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(15, 0.35, 7),
        new THREE.MeshStandardMaterial({ color: 0xe0b874, roughness: 0.7 })
    );
    bridge.position.set(-24.4, 0.22, 17);
    bridge.rotation.y = 0.15;
    bridge.castShadow = true;
    scene.add(bridge);
    addBox(-28.5, 1.4, 16, 0.65, 2.8, 0.65, 0xd3a969);
    addBox(-20.3, 1.4, 18, 0.65, 2.8, 0.65, 0xd3a969);

    const coast = new THREE.MeshStandardMaterial({ color: 0xd8c9a9, roughness: 1 });
    for (const side of [-1, 1]) {
        const bank = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 124), coast);
        bank.position.set(-27 + side * 6.8, 0.04, 0);
        bank.rotation.y = 0.15;
        scene.add(bank);
    }
}

function buildCity() {
    const random = seededRandom(2025);
    const palettes = [0xe8cda7, 0xd7b798, 0xf0dfc3, 0xc99873, 0xd8d2c2, 0xc4a687];
    const windowMaterial = new THREE.MeshStandardMaterial({
        color: 0x527f89,
        emissive: 0x263e43,
        emissiveIntensity: 0.22,
        roughness: 0.42
    });
    for (let x = -54; x <= 54; x += 12) {
        for (let z = -42; z <= 42; z += 12) {
            const bx = x + (random() - 0.5) * 5.2;
            const bz = z + (random() - 0.5) * 5.2;
            if (Math.abs(bx + 27 - 0.15 * bz) < 11) continue;
            if (Math.hypot(bx, bz) < 9.5) continue;
            if (isNearLandmark(bx, bz, 8)) continue;

            const width = 4.4 + random() * 1.8;
            const depth = 4.4 + random() * 1.8;
            const roll = random();
            const height = roll < 0.22 ? 1.55 + random() * 0.65
                : roll < 0.82 ? 2.5 + random() * 3.8
                    : 7 + random() * 6;
            const color = palettes[Math.floor(random() * palettes.length)];
            addBuilding(bx, bz, width, depth, height, color, random());
        }
    }
    addCityBuildingInstances();

    const windows = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.34, 0.28, 0.035),
        windowMaterial,
        windowPositions.length
    );
    const windowTransform = new THREE.Object3D();
    windowPositions.forEach((position, index) => {
        windowTransform.position.set(position.x, position.y, position.z);
        windowTransform.updateMatrix();
        windows.setMatrixAt(index, windowTransform.matrix);
    });
    windows.instanceMatrix.needsUpdate = true;
    windows.castShadow = false;
    scene.add(windows);
}

function addBuilding(x, z, width, depth, height, color, randomValue) {
    buildingInstances.push({ x, z, width, depth, height, color });

    const frontCount = Math.max(2, Math.floor(width / 1.2));
    const floorCount = Math.min(5, Math.max(1, Math.floor(height / 1.25)));
    const front = z + depth / 2 + 0.012;
    for (let row = 0; row < floorCount; row++) {
        for (let column = 0; column < frontCount; column++) {
            if ((row + column + Math.round(randomValue * 5)) % 4 === 0) continue;
            const wx = x + (column - (frontCount - 1) / 2) * (width / frontCount);
            windowPositions.push({ x: wx, y: 0.75 + row * 1.12, z: front });
        }
    }

    buildings.push({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2, height });
}

function addCityBuildingInstances() {
    const facade = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.89 }),
        buildingInstances.length
    );
    const roofs = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0x8c7662, roughness: 1 }),
        buildingInstances.length
    );
    const transform = new THREE.Object3D();
    buildingInstances.forEach((building, index) => {
        transform.position.set(building.x, building.height / 2, building.z);
        transform.scale.set(building.width, building.height, building.depth);
        transform.updateMatrix();
        facade.setMatrixAt(index, transform.matrix);
        facade.setColorAt(index, new THREE.Color(building.color));

        transform.position.set(building.x, building.height + 0.05, building.z);
        transform.scale.set(building.width + 0.18, 0.16, building.depth + 0.18);
        transform.updateMatrix();
        roofs.setMatrixAt(index, transform.matrix);
    });
    facade.instanceMatrix.needsUpdate = true;
    facade.instanceColor.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    scene.add(facade, roofs);
}

function addLandmarks() {
    addGalataTower(-13, -12);
    addMosque(20, 15);
    addFerry(40, -8);
}

function addGalataTower(x, z) {
    const stone = new THREE.MeshStandardMaterial({ color: 0xb47c55, roughness: 0.86 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.7, 10.5, 12), stone);
    base.position.set(x, 5.25, z);
    base.castShadow = true;
    scene.add(base);

    const ledge = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.55, 12), new THREE.MeshStandardMaterial({ color: 0xe3bd83 }));
    ledge.position.set(x, 10.4, z);
    scene.add(ledge);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.05, 2.6, 12), stone);
    upper.position.set(x, 11.9, z);
    upper.castShadow = true;
    scene.add(upper);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.5, 12), new THREE.MeshStandardMaterial({ color: 0x554842 }));
    roof.position.set(x, 14.45, z);
    roof.castShadow = true;
    scene.add(roof);
    buildings.push({ minX: x - 2.8, maxX: x + 2.8, minZ: z - 2.8, maxZ: z + 2.8, height: 14.5 });
}

function addMosque(x, z) {
    const ivory = new THREE.MeshStandardMaterial({ color: 0xe8ddc6, roughness: 0.84 });
    addBox(x, 2.1, z, 10, 4.2, 8, ivory);
    buildings.push({ minX: x - 5, maxX: x + 5, minZ: z - 4, maxZ: z + 4, height: 4.2 });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9e7561, roughness: 0.75 }));
    dome.position.set(x, 4.15, z);
    dome.castShadow = true;
    scene.add(dome);
    for (const [dx, dz] of [[-5, -3.6], [5, -3.6], [-5, 3.6], [5, 3.6]]) {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 11, 8), ivory);
        shaft.position.set(x + dx, 5.5, z + dz);
        shaft.castShadow = true;
        scene.add(shaft);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0xb78d55 }));
        tip.position.set(x + dx, 11.7, z + dz);
        scene.add(tip);
        buildings.push({ minX: x + dx - 0.35, maxX: x + dx + 0.35, minZ: z + dz - 0.35, maxZ: z + dz + 0.35, height: 12.3 });
    }
}

function addFerry(x, z) {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(7, 1.6, 2.6), new THREE.MeshStandardMaterial({ color: 0xf1e6cc, roughness: 0.7 }));
    hull.position.set(x, 0.35, z);
    hull.rotation.y = -0.28;
    hull.castShadow = true;
    scene.add(hull);
    addBox(x, 1.7, z, 3.6, 1.4, 2, 0xd7d5c7);
    for (let i = 0; i < 4; i++) {
        const window = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.05), new THREE.MeshStandardMaterial({ color: 0x5ca0a4 }));
        window.position.set(x - 1.2 + i * 0.8, 1.95, z + 1.03);
        scene.add(window);
    }
}

function addNeighborhoodSigns() {
    neighborhoods.forEach((place) => {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 128;
        const context = canvas.getContext('2d');
        context.fillStyle = 'rgba(23, 54, 59, .82)';
        context.beginPath();
        context.roundRect(10, 10, 492, 108, 26);
        context.fill();
        context.fillStyle = '#f6d79d';
        context.font = '700 43px DM Sans, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(place.name.toLocaleUpperCase('tr-TR'), 256, 65);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        label.position.set(place.x, 6, place.z);
        label.scale.set(5.5, 1.4, 1);
        scene.add(label);
    });
}

function addCollectibles() {
    itemSpots.forEach(([x, z], id) => {
        const isHeld = id === savedHoldingId;
        if (collectedIds.has(id) && !isHeld) return;
        const [spawnX, spawnZ] = findOpenSpot(x, z);
        const type = ITEM_TYPES[id % ITEM_TYPES.length];
        const group = new THREE.Group();
        let geometry;
        if (type.shape === 'torus') geometry = new THREE.TorusGeometry(0.48, 0.18, 10, 20);
        else if (type.shape === 'diamond') geometry = new THREE.OctahedronGeometry(0.6, 0);
        else if (type.shape === 'flower') geometry = new THREE.TorusKnotGeometry(0.34, 0.12, 40, 8);
        else geometry = new THREE.SphereGeometry(0.48, 16, 12);

        const gem = new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({ color: type.color, emissive: type.color, emissiveIntensity: 0.22, roughness: 0.34, metalness: 0.12 })
        );
        gem.castShadow = true;
        group.add(gem);

        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.78, 0.045, 6, 28),
            new THREE.MeshBasicMaterial({ color: type.color, transparent: true, opacity: 0.72 })
        );
        ring.rotation.x = Math.PI / 2;
        group.add(ring);
        group.position.set(isHeld ? player.x : spawnX, isHeld ? 2.8 : 1.25, isHeld ? player.z - 0.8 : spawnZ);
        scene.add(group);
        const item = { id, name: type.name, mesh: group, baseY: isHeld ? 2.8 : 1.25, phase: id * 0.8 };
        collectibles.push(item);
        if (isHeld) heldItem = item;
    });
}

function findOpenSpot(x, z) {
    const isOpen = (spotX, spotZ) => !collides(spotX, spotZ)
        && collectibles.every((item) => Math.hypot(item.mesh.position.x - spotX, item.mesh.position.z - spotZ) > 1.8);
    if (isOpen(x, z)) return [x, z];

    for (let radius = 1.5; radius <= 24; radius += 1.5) {
        for (let step = 0; step < 16; step++) {
            const angle = (step / 16) * Math.PI * 2;
            const spotX = x + Math.cos(angle) * radius;
            const spotZ = z + Math.sin(angle) * radius;
            if (isOpen(spotX, spotZ)) return [spotX, spotZ];
        }
    }
    return [x, z];
}

function addPlayer() {
    playerModel = new THREE.Group();
    const coat = new THREE.MeshStandardMaterial({ color: 0xd36f50, roughness: 0.72 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x263b45, roughness: 0.82 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xd8a27b, roughness: 0.82 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 0.78, 4, 8), coat);
    body.position.y = 1.15;
    body.castShadow = true;
    playerModel.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), skin);
    head.position.set(0, 2.03, 0);
    head.castShadow = true;
    playerModel.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark);
    hair.position.set(0, 2.12, 0);
    playerModel.add(hair);
    for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.58, 8), dark);
        leg.position.set(side * 0.2, 0.4, 0);
        playerModel.add(leg);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.69, 8), coat);
        arm.position.set(side * 0.52, 1.27, 0);
        arm.rotation.z = side * -0.16;
        playerModel.add(arm);
    }
    playerModel.position.set(player.x, player.y, player.z);
    scene.add(playerModel);

    playerShadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.67, 24),
        new THREE.MeshBasicMaterial({ color: 0x263b39, transparent: true, opacity: 0.22, depthWrite: false })
    );
    playerShadow.rotation.x = -Math.PI / 2;
    playerShadow.position.set(player.x, 0.02, player.z);
    scene.add(playerShadow);
}

function addBox(x, y, z, width, height, depth, color) {
    const material = typeof color === 'number'
        ? new THREE.MeshStandardMaterial({ color, roughness: 0.88 })
        : color;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
}

function isNearLandmark(x, z, radius) {
    return Math.hypot(x + 13, z + 12) < radius || Math.hypot(x - 20, z - 15) < radius;
}

function seededRandom(seed) {
    let value = seed;
    return () => {
        value = (value * 1664525 + 1013904223) % 4294967296;
        return value / 4294967296;
    };
}

function gameLoop(timestamp) {
    if (!running) return;
    adaptRenderingQuality(timestamp);
    const delta = Math.min(clock.getDelta(), 0.2);
    updatePlayer(delta);
    updateCollectibles(delta);
    updateCamera(delta);
    updateLocation();

    saveTimer += delta;
    if (saveTimer >= 3) {
        saveTimer = 0;
        saveGame();
    }

    renderer.render(scene, camera);
    requestAnimationFrame(gameLoop);
}

function adaptRenderingQuality(timestamp) {
    if (lastFrameTime !== null && timestamp - lastFrameTime > 75) {
        slowFrameCount++;
        if (slowFrameCount >= 3 && !lowResolution) {
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.75));
            resizeRenderer();
            lowResolution = true;
        }
    } else {
        slowFrameCount = 0;
    }
    lastFrameTime = timestamp;
}

function updatePlayer(delta) {
    let moveX = Number(keys.d) - Number(keys.a);
    let moveZ = Number(keys.s) - Number(keys.w);
    const length = Math.hypot(moveX, moveZ);
    if (length > 0) {
        moveX /= length;
        moveZ /= length;
        const stepX = moveX * PLAYER_SPEED * delta;
        const stepZ = moveZ * PLAYER_SPEED * delta;
        const blockedHint = 'Bu binayı aşmak için çevresinden dola veya alçak bir çatının üstünden zıpla.';
        const movedX = moveAlongAxis('x', stepX);
        const movedZ = moveAlongAxis('z', stepZ);
        if (!movedX || !movedZ) showHint(blockedHint, 1700);
        player.facing = Math.atan2(moveX, moveZ);
        playerModel.rotation.y = player.facing;
    }

    if (!player.grounded) {
        player.velocityY -= GRAVITY * delta;
        player.y = Math.max(0, player.y + player.velocityY * delta);
        if (player.y === 0) {
            player.grounded = true;
            player.velocityY = 0;
        }
    }

    playerModel.position.set(player.x, player.y, player.z);
    playerShadow.position.set(player.x, 0.025, player.z);
    playerShadow.material.opacity = Math.max(0.08, 0.22 - player.y * 0.04);

    if (heldItem) {
        heldItem.mesh.position.set(player.x, player.y + 2.8, player.z - 0.8);
        heldItem.mesh.rotation.y += delta * 1.8;
    }
}

function moveAlongAxis(axis, distance) {
    const steps = Math.max(1, Math.ceil(Math.abs(distance) / 0.25));
    const step = distance / steps;
    for (let index = 0; index < steps; index++) {
        const x = axis === 'x' ? player.x + step : player.x;
        const z = axis === 'z' ? player.z + step : player.z;
        if (collides(x, z)) return false;
        if (axis === 'x') player.x = x;
        else player.z = z;
    }
    return true;
}

function collides(x, z) {
    if (Math.abs(x) > WORLD_LIMIT_X || Math.abs(z) > WORLD_LIMIT_Z) return true;
    const overWater = Math.abs(x + 27 - 0.15 * z) < 6.7 && Math.abs(z - 17) > 5.3;
    if (overWater) return true;

    return buildings.some((building) => {
        if (player.y > building.height + 0.15) return false;
        const nearestX = Math.max(building.minX, Math.min(x, building.maxX));
        const nearestZ = Math.max(building.minZ, Math.min(z, building.maxZ));
        return (x - nearestX) ** 2 + (z - nearestZ) ** 2 < PLAYER_RADIUS ** 2;
    });
}

function updateCollectibles(delta) {
    collectibles.forEach((item) => {
        if (item === heldItem) return;
        item.phase += delta * 1.8;
        item.mesh.position.y = item.baseY + Math.sin(item.phase) * 0.18;
        item.mesh.rotation.y += delta * 0.8;
    });
}

function updateCamera(delta) {
    const target = new THREE.Vector3(player.x + 17, player.y + 24, player.z + 27);
    camera.position.lerp(target, Math.min(1, delta * 2.3));
    camera.lookAt(player.x, player.y + 0.5, player.z);
}

function jump() {
    if (running && player.grounded) {
        player.velocityY = JUMP_SPEED;
        player.grounded = false;
    }
}

function pickUpItem() {
    if (heldItem) {
        showHint('Elinde zaten bir hatıra var. E ile bırakabilirsin.');
        return;
    }
    const nearest = collectibles
        .filter((item) => item !== heldItem)
        .map((item) => ({ item, distance: Math.hypot(item.mesh.position.x - player.x, item.mesh.position.z - player.z) }))
        .sort((a, b) => a.distance - b.distance)[0];
    if (!nearest || nearest.distance > 2.6) {
        showHint('Bir hatırayı almak için ona biraz daha yaklaş.');
        return;
    }
    heldItem = nearest.item;
    heldItem.baseY = 2.8;
    collectedIds.add(heldItem.id);
    holdingLabel.textContent = heldItem.name;
    updateScore();
    saveGame();
    showHint(`${heldItem.name} çantana eklendi.`);
}

function dropItem() {
    if (!heldItem) {
        showHint('Çantan boş. Yakındaki bir hatırayı Q ile al.');
        return;
    }
    heldItem.mesh.position.set(player.x + Math.sin(player.facing) * 1.6, 1.25, player.z + Math.cos(player.facing) * 1.6);
    heldItem.baseY = 1.25;
    heldItem.phase = 0;
    collectedIds.delete(heldItem.id);
    holdingLabel.textContent = 'Boş';
    updateScore();
    showHint(`${heldItem.name} yere bırakıldı.`);
    heldItem = null;
    saveGame();
}

function updateScore() {
    scoreLabel.textContent = `${collectedIds.size} / ${itemSpots.length}`;
}

function updateLocation() {
    const place = neighborhoods
        .map((candidate) => ({ candidate, distance: Math.hypot(candidate.x - player.x, candidate.z - player.z) }))
        .sort((a, b) => a.distance - b.distance)[0].candidate;
    if (place.name !== lastLocation) {
        lastLocation = place.name;
        locationLabel.textContent = place.name;
    }
}

function showHint(message, duration = 2200) {
    hint.textContent = message;
    hint.classList.add('visible');
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => hint.classList.remove('visible'), duration);
}

function resizeRenderer() {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function clearKeys() {
    Object.keys(keys).forEach((key) => { keys[key] = false; });
}
