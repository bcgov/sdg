import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const changeYourAddress: ImportedService = {
  id: 'b8c4e1f0-7a2d-4e9b-8c3f-5a1d9e2b4c6f',
  content: {
    name: { en: 'Change your address' },
    description: {
      en: "Use Address Change BC when you move to a new home within B.C. You can update the address for your B.C. driver's licence, your BC Services Card and your Medical Services Plan (MSP) account at the same time.\n\nBy law, you must report your new address within 10 days of moving if you have a B.C. driver's licence or MSP coverage.\n\nThis service does not update everything. You still need to:\n\n- see your Autoplan broker to change the address on your vehicle insurance\n- tell PharmaCare and your doctor\n- contact ICBC to change the address on a BC Identification Card (BCID)\n\nTo change a corporation's, sole proprietorship's or partnership's address, use the BC Business Registry instead.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfCitizensServices],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    isGroupedBy: ['moving'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Change your home address with Address Change BC.' },
        sdg: { accessURL: 'https://addresschange.gov.bc.ca/' },
      },
      {
        type: 'online',
        description: { en: 'Read about changing the address on your BC Services Card.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/governments/government-id/bc-services-card/your-card/change-personal-information#address',
        },
      },
      {
        type: 'phone',
        description: {
          en: 'Change your address by phone. Call 604-775-0011 in Vancouver or 1-866-775-0011 from elsewhere in B.C.',
        },
        openingHours: { en: 'Monday to Friday, 8 a.m. to 5 p.m. Pacific time' },
      },
      {
        type: 'in-person',
        description: { en: "Change the address on your driver's licence or BCID at an ICBC driver licensing office." },
        sdg: { accessURL: 'https://www.icbc.com/locators/driver-licensing-office' },
      },
    ],
    holdsRequirement: [
      {
        type: 'residency',
        description: { en: 'You must live in B.C. and be moving to another address in B.C.' },
      },
      {
        type: 'licence-or-registration',
        description: {
          en: "To update both ICBC and MSP online, you need a B.C. driver's licence or a BC Services Card.",
        },
      },
      {
        type: 'family-or-relationship',
        description: {
          en: 'Only the MSP account holder can change the MSP address. The change covers everyone on the account.',
        },
      },
      {
        type: 'licence-or-registration',
        description: {
          en: "You can't use this service for a BCID. If you have an enhanced driver's licence or enhanced identity card, you must apply for a new one in person.",
        },
      },
      {
        type: 'licence-or-registration',
        description: {
          en: "If you don't drive, ICBC asks you to call to update a photo BC Services Card. For a card without a photo, call Health Insurance BC.",
        },
      },
    ],
    hasInputType: [
      {
        description: { en: 'Your old and new home addresses, your new mailing address and the date of your move.' },
        sdg: { customName: { en: 'Old and new addresses' } },
      },
      {
        type: 'drivers-licence',
        description: {
          en: "Your driver's licence number, to update your address with ICBC. You may also be asked for your height and weight as shown on your licence.",
        },
      },
      {
        description: { en: 'Needed to update your address with ICBC. If you forgot it, call ICBC at 1-800-950-1498.' },
        sdg: { customName: { en: 'ICBC security keyword' } },
      },
      {
        type: 'personal-health-number',
        description: { en: "The MSP account holder's number, to update your address with MSP." },
      },
      {
        description: { en: 'Your full name, date of birth and daytime phone number.' },
        sdg: { customName: { en: 'Personal details' } },
      },
    ],
    produces: [
      {
        type: 'record-or-document',
        name: { en: 'Address sticker for your card' },
        description: {
          en: "Mailed to your new address after your move date. You put it on your driver's licence or photo BC Services Card.",
        },
      },
      {
        type: 'registration',
        name: { en: 'Updated address on file' },
        description: {
          en: 'Your MSP address changes for everyone on your account. If you use the BC Services Card app, your address there updates automatically when your card is updated.',
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '604-775-0011',
        openingHours: { en: 'Monday to Friday, 8 a.m. to 5 p.m. Pacific time.' },
        sdg: {
          purpose: { en: 'Help with this service, Vancouver' },
        },
      },
      {
        hasTelephone: '1-866-775-0011',
        openingHours: {
          en: 'Monday to Friday, 8 a.m. to 5 p.m. Pacific time. Help with the website starts at 7:30 a.m. Closed on statutory holidays.',
        },
        sdg: {
          purpose: { en: 'Help with this service, elsewhere in B.C.' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Motor Vehicle Act (sections 14 and 31)' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96318_01',
      },
      {
        name: { en: 'Medicare Protection Act (section 7.3)' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96286_01',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'none',
      },
    },
  },
};
