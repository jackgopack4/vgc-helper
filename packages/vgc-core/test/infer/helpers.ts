export * from '../../src';
import {lookupMove} from '../../src/dex';
export const lookupMoveTypes = (name: string): string => (lookupMove(name) as {type: string}).type;
