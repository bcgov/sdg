import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const healthGateway: ImportedService = {
  id: 'be7bd825-aaae-49b4-8f45-80d1edfdfd7e',
  content: {
    name: { en: 'Health Gateway' },
    description: {
      en: 'Health Gateway shows your B.C. health records in one place. The records come from several health databases across the province. You can use the website or the mobile app.\n\nYou can view:\n- lab results from 2020 on\n- some imaging reports from September 2023 on, from public health authority facilities\n- medications you got from B.C. pharmacies\n- immunizations from public health clinics and pharmacies\n- health visits and hospital visits\n- Special Authority requests for drug coverage\n- BC Cancer screening letters\n- your organ donor registration\n\nThe first time you log in, it can take up to 4 days for all your available records to appear. Health Gateway does not hold every health record, and it cannot change a record. To fix an error, contact the place where you got care.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfHealth],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Log in to the Health Gateway website to view your records.' },
        sdg: { accessURL: 'https://www.healthgateway.gov.bc.ca' },
      },
      {
        type: 'online',
        description: { en: 'Read what records are available and how to get started.' },
        sdg: { accessURL: 'https://www2.gov.bc.ca/gov/content/health/managing-your-health/health-gateway' },
      },
      {
        type: 'mobile-app',
        description: {
          en: 'Get the Health Gateway app for your phone or tablet from the Apple App Store or Google Play. The page links to both.',
        },
        sdg: { accessURL: 'https://www2.gov.bc.ca/gov/content/health/managing-your-health/health-gateway' },
      },
    ],
    holdsRequirement: [
      {
        type: 'age',
        description: { en: 'You must be 12 or older to have your own account.' },
      },
      {
        type: 'proof-of-identity',
        description: { en: 'You need a BC Services Card and a BC Services Card account to log in.' },
      },
      {
        type: 'family-or-relationship',
        description: {
          en: 'You can add your child or dependent who is 11 or younger to your account. You will see only their immunization records and schedule. Your access ends when they turn 12.',
        },
      },
    ],
    hasInputType: [
      {
        type: 'bc-services-card',
        description: {
          en: 'You need the card to set up your BC Services Card account. To add a child, use the details on their BC Services Card, not a CareCard.',
        },
      },
      {
        description: {
          en: 'Log in with the BC Services Card app on your phone or tablet. If you do not have a mobile device, use a username and password with a BC Token. You can pick up a BC Token at a Service BC location.',
        },
        sdg: { customName: { en: 'BC Services Card account' } },
      },
      {
        type: 'personal-health-number',
        description: {
          en: 'To add a child who is 11 or younger, you need their 10-digit Personal Health Number, full name and date of birth.',
        },
      },
    ],
    produces: [
      {
        type: 'record-or-document',
        name: { en: 'Your B.C. health records' },
        description: {
          en: 'You can view your records online and download many of them, such as imaging reports and immunization records.',
        },
      },
    ],
    contactPoint: [
      {
        hasEmail: 'HealthGateway@gov.bc.ca',
        contactPage: 'https://www2.gov.bc.ca/gov/content/health/managing-your-health/health-gateway/guide',
        sdg: {
          purpose: { en: 'Help with Health Gateway' },
        },
      },
      {
        hasTelephone: '1-888-356-2741',
        contactPage: 'https://id.gov.bc.ca/static/help/contact-us.html',
        openingHours: { en: 'Monday to Friday, 7:30 am to 5 pm Pacific Time. Closed on statutory holidays.' },
        sdg: {
          purpose: { en: 'Help with your BC Services Card account, toll-free in Canada and the U.S.' },
        },
      },
      {
        hasTelephone: '604-660-2355',
        contactPage: 'https://id.gov.bc.ca/static/help/contact-us.html',
        openingHours: { en: 'Monday to Friday, 7:30 am to 5 pm Pacific Time. Closed on statutory holidays.' },
        sdg: {
          purpose: { en: 'Help with your BC Services Card account, Lower Mainland or outside Canada and the U.S.' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Freedom of Information and Protection of Privacy Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96165_00',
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
