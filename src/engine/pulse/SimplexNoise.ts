/**
 * Deterministic 2D Simplex Noise flow field (restored from backup `src_backup_2.1`
 * and upgraded for Pulse WebGL `OrganicFloat` ethereal floating particles).
 */

const grad3 = [
    [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
    [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
    [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
];

function dot(g: number[], x: number, y: number): number {
    return g[0] * x + g[1] * y;
}

function buildPermutationTable(seed: string): Uint8Array {
    let state = 0;
    for (let i = 0; i < seed.length; i++) state = (state + seed.charCodeAt(i)) | 0;
    if (state === 0) state = 1;

    const nextRand = () => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        return (state >>> 0) / 4294967296;
    };

    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
        const r = Math.floor(nextRand() * (i + 1));
        const tmp = p[i];
        p[i] = p[r];
        p[r] = tmp;
    }
    return p;
}

export class SimplexNoise {
    private perm: Uint8Array;
    private permMod12: Uint8Array;

    constructor(seed = 'iamedeiros-pulse') {
        const p = buildPermutationTable(seed);
        this.perm = new Uint8Array(512);
        this.permMod12 = new Uint8Array(512);
        for (let i = 0; i < 512; i++) {
            this.perm[i] = p[i & 255];
            this.permMod12[i] = this.perm[i] % 12;
        }
    }

    noise2D(xin: number, yin: number): number {
        let n0 = 0;
        let n1 = 0;
        let n2 = 0;
        const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
        const s = (xin + yin) * F2;
        const i = Math.floor(xin + s);
        const j = Math.floor(yin + s);
        const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;
        const t = (i + j) * G2;
        const X0 = i - t;
        const Y0 = j - t;
        const x0 = xin - X0;
        const y0 = yin - Y0;

        let i1 = 0;
        let j1 = 0;
        if (x0 > y0) {
            i1 = 1;
            j1 = 0;
        } else {
            i1 = 0;
            j1 = 1;
        }

        const x1 = x0 - i1 + G2;
        const y1 = y0 - j1 + G2;
        const x2 = x0 - 1.0 + 2.0 * G2;
        const y2 = y0 - 1.0 + 2.0 * G2;

        const ii = i & 255;
        const jj = j & 255;

        let t0 = 0.5 - x0 * x0 - y0 * y0;
        if (t0 >= 0) {
            t0 *= t0;
            n0 = t0 * t0 * dot(grad3[this.permMod12[ii + this.perm[jj]]], x0, y0);
        }
        let t1 = 0.5 - x1 * x1 - y1 * y1;
        if (t1 >= 0) {
            t1 *= t1;
            n1 = t1 * t1 * dot(grad3[this.permMod12[ii + i1 + this.perm[jj + j1]]], x1, y1);
        }
        let t2 = 0.5 - x2 * x2 - y2 * y2;
        if (t2 >= 0) {
            t2 *= t2;
            n2 = t2 * t2 * dot(grad3[this.permMod12[ii + 1 + this.perm[jj + 1]]], x2, y2);
        }
        return 70.0 * (n0 + n1 + n2);
    }
}
