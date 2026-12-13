import { findMatches, type RegexInput } from './regex-matches';

self.onmessage = ({ data }: MessageEvent<RegexInput>) => self.postMessage(findMatches(data));
