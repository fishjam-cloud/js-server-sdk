import { describe, expect, it } from 'vitest';
import * as compositionOpenapi from '@fishjam-cloud/composition-openapi';
import * as sdk from '../src';

const compositionConstants = [
  'AudioChannels',
  'AudioMixingStrategy',
  'HorizontalAlign',
  'OpusEncoderPreset',
  'Overflow',
  'RescaleMode',
  'TextStyle',
  'TextWeight',
  'TextWrapMode',
  'VerticalAlign',
  'ViewDirection',
] as const;

describe('package exports', () => {
  it.each(compositionConstants)('exports %s as a runtime value', (name) => {
    expect(sdk[name]).toBe(compositionOpenapi[name]);
    expect(sdk[name]).toBeTypeOf('object');
  });
});
