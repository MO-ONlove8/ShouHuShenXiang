// PROTOTYPE - NOT FOR PRODUCTION
import {ImageAsset, JsonAsset, resources} from 'cc';
import {inspectCompatibility} from './CompatibilityProbe';

/** Example: call once from the isolated diagnostic scene's start(). */
export function runT2Scene(): void {
    const emit = (record: object): void => console.log('T2_DIAGNOSTIC ' + JSON.stringify(record));
    resources.load('actor_combat', JsonAsset, (error, table) => {
        if (error || !table) {
            emit({pass: false, stage: 'table'});
            return;
        }
        const probe = inspectCompatibility(table.json);
        resources.load('march', ImageAsset, (imageError, image) => {
            if (imageError || !image) {
                emit({pass: false, stage: 'image', probe});
                return;
            }
            emit({pass: probe.pass && image.width > 0 && image.height > 0,
                width: image.width, height: image.height, probe});
        });
    });
}
