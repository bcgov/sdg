import { code, type CodeList } from './code-list.js';

/**
 * Regions a service or organization covers: Canada, the province, and the eight economic regions Statistics Canada
 * divides B.C. into.
 */
export const regions: CodeList = [
  code('canada', 'Canada'),
  code('british-columbia', 'British Columbia'),
  code('vancouver-island-and-coast', 'Vancouver Island and Coast'),
  code('lower-mainland-southwest', 'Lower Mainland-Southwest'),
  code('thompson-okanagan', 'Thompson-Okanagan'),
  code('kootenay', 'Kootenay'),
  code('cariboo', 'Cariboo'),
  code('north-coast', 'North Coast'),
  code('nechako', 'Nechako'),
  code('northeast', 'Northeast'),
];
