import { auditNode, cancelAudit, runAudit } from './audit/engine';
import { emit, handle, listen } from './bridge';
import { getEnv } from './env';
import { applyFixes } from './fix/apply';
import { replaceWithLogo } from './fix/brand';
import { cancelRequest, replaceWithInstance, requestInstance } from './fix/detached';
import { resetOverrides } from './fix/reset';
import { RULE_IDS } from '../shared/rules';
import { focusNode } from './focus';
import { importLibrary, listLibraries } from './library';
import { scanRegistry } from './registry/scan';
import { deleteFromCatalog, getFromCatalog, listCatalog, saveToCatalog } from './storage/catalog';
import { setIgnored } from './storage/ignores';
import { getPrefs, setPrefs } from './storage/prefs';
import { getProfiles, setDocumentProfile } from './storage/profile';
import { getActiveInventory, getActiveSystem, getReferenceModes, setActiveSystem, setReferenceMode } from './system';

figma.skipInvisibleInstanceChildren = true;
figma.showUI(__html__, { width: 420, height: 640, themeColors: true, title: 'Abide' });

handle('env/get', getEnv);
handle('prefs/get', getPrefs);
handle('prefs/set', setPrefs);

handle('registry/scan', scanRegistry);

handle('catalog/list', listCatalog);
handle('catalog/get', ({ id }) => getFromCatalog(id));
handle('catalog/save', ({ inventory }) => saveToCatalog(inventory));
handle('catalog/delete', ({ id }) => deleteFromCatalog(id));

handle('library/list', listLibraries);
handle('library/import', ({ libraryName, collectionKeys }) => importLibrary(libraryName, collectionKeys));

handle('system/get-active', getActiveSystem);
handle('system/set-active', ({ id }) => setActiveSystem(id));
handle('system/set-reference-mode', ({ collectionKey, modeId }) => setReferenceMode(collectionKey, modeId));

handle('profile/get', getProfiles);
handle('profile/set', ({ profile }) => setDocumentProfile(profile));

handle('audit/start', async ({ scope }) => {
  const [inventory, system] = await Promise.all([getActiveInventory(), getActiveSystem()]);
  return runAudit({ scope, inventory, libraryStatus: system?.libraryStatus ?? null, referenceModes: getReferenceModes() });
});
handle('audit/cancel', cancelAudit);

handle('node/focus', ({ nodeId }) => focusNode(nodeId));
handle('fix/apply', ({ items }) => applyFixes(items));
handle('detached/replace', ({ nodeId }) => replaceWithInstance(nodeId));
const recheckDetached = async (nodeId: string) =>
  auditNode(nodeId, ['component/detached'], await getActiveInventory(), getReferenceModes());
handle('detached/request', async ({ nodeId, note, annotation }) => {
  const { annotated } = await requestInstance(nodeId, note, annotation);
  return { annotated, findings: await recheckDetached(nodeId) };
});
handle('detached/cancel-request', async ({ nodeId }) => {
  await cancelRequest(nodeId);
  return { findings: await recheckDetached(nodeId) };
});
handle('override/reset', async ({ nodeId, groups }) => {
  await resetOverrides(nodeId, groups);
  return { findings: await auditNode(nodeId, [...RULE_IDS], await getActiveInventory(), getReferenceModes()) };
});
handle('brand/replace', ({ nodeId, componentKey }) => replaceWithLogo(nodeId, componentKey));
handle('ignore/set', ({ items, ignored }) => setIgnored(items, ignored));

const emitSelection = () =>
  emit({ type: 'selection', count: figma.currentPage.selection.length, pageName: figma.currentPage.name });
figma.on('selectionchange', emitSelection);
figma.on('currentpagechange', emitSelection);

listen();
