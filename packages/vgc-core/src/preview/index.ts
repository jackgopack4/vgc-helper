export {PREVIEW_CONFIG, PREVIEW_PROFILES, withPreviewConfig, type PreviewConfig, type PreviewConfigOverride} from './config';
export {moveRolesOf, ROLE_MOVES} from './roles';
export type {
  PreviewInput, PreviewOptions, PreviewOption, PreviewResult, PreviewMatrix, BaseRows, DealtCell, TakenCell, SpeedCell, MoveRoles, TermName,
} from './types';
export {createPreviewJob, buildPreviewMatrix, type PreviewJob, type JobProgress, type MatrixResult} from './matrix';
export {oppWeights, usageAffinity} from './oppweights';
export {termsOf, contributionsOf, scoreOf, withBase, SIGN, TERM_NAMES} from './terms';
export {rankOptions, compareOptions} from './rank';
export {explain} from './reason';
export {selectPreview, createSelectJob, type SelectJob} from './select';
