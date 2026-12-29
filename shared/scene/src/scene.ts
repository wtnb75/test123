/** The part of a Phaser Scene that leaving needs. Structural, so the package needs no Phaser import. */
export interface ExitScene {
    scene: { start(key: string, data?: object): unknown };
}

/**
 * Leaves the Scene for another at most once: a second input in the same frame would otherwise queue two
 * Scene starts and leave both running.
 */
export class SceneExit {
    private left = false;

    constructor(private readonly scene: ExitScene) {}

    /** Whether the Scene is already on its way out. */
    get leaving(): boolean {
        return this.left;
    }

    to(key: string, data: object = {}): void {
        if (this.left) return;
        this.left = true;
        // Always pass data: Phaser keeps a Scene's previous start data when given none.
        this.scene.scene.start(key, data);
    }
}
