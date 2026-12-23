import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const wild: ImportedService = {
  id: '28f22026-1b41-4aac-a348-ef8a98467e1a',
  content: {
    name: { en: 'WILD' },
    description: {
      en: "WILD (Wildlife Information and Licensing Data) is B.C.'s online system for freshwater fishing, hunting and trapping. To use it, you need a Fish and Wildlife ID (FWID), a free, permanent number linked to your online profile.\n\nIn WILD you can:\n- Get an FWID, or find one you forgot\n- Buy freshwater fishing and hunting licences\n- Apply for limited entry hunting and check your results\n- Add proof of your identity, residency and hunter safety training\n- Submit hunting and trapping reports\n- Pay guide outfitter royalties\n\nWILD doesn't cover fishing in tidal (salt) water. That licence comes from Fisheries and Oceans Canada.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfWaterLandAndResourceStewardship],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Log in to WILD with a Basic BCeID or BC Services Card account.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/wild-system/wild-login',
        },
      },
      {
        type: 'online',
        description: { en: 'Read about WILD, the Fish and Wildlife ID and credentials.' },
        sdg: { accessURL: 'https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/wild-system' },
      },
      {
        type: 'in-person',
        description: {
          en: 'FrontCounter BC offices: get an FWID, prove your identity and buy licences. Contact the office before you visit. Hours vary by office.',
        },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/industry/natural-resource-use/natural-resource-permits/fcbc-locations',
        },
      },
      {
        type: 'in-person',
        description: {
          en: 'Service BC offices: get an FWID, apply for credentials and buy hunting licences. Services and hours vary by office.',
        },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/governments/organizational-structure/ministries-organizations/ministries/citizens-services/servicebc',
        },
      },
      {
        type: 'in-person',
        description: {
          en: 'Licence vendors: many businesses sell fishing and hunting licences, and some create FWIDs. Contact the vendor first to check what they offer.',
        },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/hunting-and-fishing-licence-retail-vendors',
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'licence-or-registration',
        description: { en: 'You need an FWID to buy a licence or use other WILD services.' },
      },
      {
        type: 'residency',
        description: { en: 'You can log in with a BC Services Card account only if you live in Canada.' },
      },
      {
        type: 'residency',
        description: {
          en: 'Some licences and services are only for B.C. residents. In most cases, Canadian citizens and permanent residents must have lived in B.C. for at least 6 of the last 12 months. Others must have lived in B.C. for at least the past 12 months.',
        },
      },
      {
        type: 'age',
        description: {
          en: "You must be 10 or older to get a hunting licence. You also can't be suspended or prohibited from holding a licence under the Wildlife Act.",
        },
      },
      {
        type: 'age',
        description: {
          en: 'For freshwater fishing, you need a licence if you are 16 or older. Different rules apply to children under 16 who live outside B.C.',
        },
      },
      {
        type: 'education',
        description: {
          en: 'To get a B.C. resident hunting licence, you need a hunting credential, which shows that you finished hunter safety training.',
        },
      },
      {
        type: 'licence-or-registration',
        description: {
          en: 'To apply for limited entry hunting, you need an active B.C. resident credential, plus a hunting credential or a First Nations licence exemption credential.',
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'Use one of these to log in. A BC Services Card account confirms your identity, and your B.C. residency if you are eligible.',
        },
        sdg: { customName: { en: 'Basic BCeID or BC Services Card account' } },
      },
      {
        description: {
          en: "Needed for some hunting services if you log in with a Basic BCeID. If you are 16 or older, it must have a photo, such as a driver's licence, passport or permanent resident card. Optional if you only buy fishing licences.",
        },
        sdg: { customName: { en: 'Proof of identity' } },
      },
      {
        description: {
          en: 'Needed for a B.C. resident credential if you log in with a Basic BCeID. For example, a BCID or BC Services Card issued at least 6 months ago. B.C. resident credentials expire every 5 years.',
        },
        sdg: { customName: { en: 'Proof of B.C. residency' } },
      },
      {
        description: {
          en: 'Needed for a hunting credential. For example, a Conservation and Outdoor Recreation Education (CORE) certificate.',
        },
        sdg: { customName: { en: 'Proof of hunter safety training' } },
      },
    ],
    hasCost: [
      {
        hasValue: 0,
        description: { en: 'Fish and Wildlife ID (FWID)' },
      },
      {
        hasValue: 41.15,
        description: { en: 'Annual freshwater fishing licence, B.C. resident' },
      },
      {
        hasValue: 22.86,
        description: { en: 'Eight-day freshwater fishing licence, B.C. resident' },
      },
      {
        hasValue: 11.43,
        description: { en: 'One-day freshwater fishing licence, B.C. resident' },
      },
      {
        hasValue: 5.71,
        description: { en: 'Annual freshwater fishing licence, B.C. resident aged 65 or older' },
      },
      {
        hasValue: 62.87,
        description: {
          en: 'Annual freshwater fishing licence, Canadian citizen or permanent resident who is not a B.C. resident',
        },
      },
      {
        hasValue: 91.44,
        description: {
          en: 'Annual freshwater fishing licence, non-resident who is not a Canadian citizen or permanent resident',
        },
      },
      {
        hasValue: 32,
        description: { en: 'B.C. resident hunting licence: $25 plus a $7 conservation surcharge. GST is extra.' },
      },
      {
        hasValue: 7,
        description: {
          en: 'B.C. resident hunting licence, aged 65 or older: $6 plus a $1 conservation surcharge. GST is extra.',
        },
      },
      {
        hasValue: 75,
        description: {
          en: 'Hunting licence, Canadian citizen or permanent resident who is not a B.C. resident: $53 plus a $22 conservation surcharge. GST is extra.',
        },
      },
      {
        hasValue: 180,
        description: {
          en: 'Hunting licence, non-resident who is not a Canadian citizen or permanent resident: $126 plus a $54 conservation surcharge. GST is extra.',
        },
      },
      {
        description: {
          en: 'Other licences, stamps, limited entry hunting applications and guide outfitter royalties have their own fees.',
        },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'Fish and Wildlife ID (FWID)' },
        description: { en: 'A permanent number. Carry photo ID and be ready to give your FWID when you hunt or fish.' },
      },
      {
        type: 'licence',
        name: { en: 'Freshwater fishing or hunting licence' },
        description: { en: 'Linked to your FWID profile.' },
      },
      {
        type: 'decision',
        name: { en: 'Limited entry hunting draw result' },
        description: { en: "Hunts are given out by random draw. Applying doesn't guarantee you a hunt." },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-877-855-3222',
        hasEmail: 'FrontCounterBC@gov.bc.ca',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/industry/natural-resource-use/natural-resource-permits/fcbc-locations',
        sdg: {
          purpose: { en: 'FrontCounter BC, toll-free' },
        },
      },
      {
        hasTelephone: '1-778-372-0729',
        sdg: {
          purpose: { en: 'FrontCounter BC, outside North America' },
        },
      },
      {
        hasTelephone: '250-356-5142',
        hasEmail: 'LimitedEntry.Hunting@gov.bc.ca',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/hunting/limited-entry-hunting',
        sdg: {
          purpose: { en: 'Limited entry hunting' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Wildlife Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96488_01',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'listed',
      },
    },
  },
};
