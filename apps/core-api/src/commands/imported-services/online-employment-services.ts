import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const onlineEmploymentServices: ImportedService = {
  id: 'e24bb3fb-b922-472a-845a-108c2810d699',
  content: {
    name: { en: 'Online Employment Services' },
    description: {
      en: 'Online Employment Services (OES) is the secure WorkBC website where you apply for free help to prepare for, find and keep a job. You can:\n\n- apply for WorkBC services\n- upload documents to support your application\n- message WorkBC Centre staff\n- view your personal action plan\n\nYou can apply for employment services with an employment counsellor, financial support for apprentices, self-serve services at a WorkBC Centre, and assistive technology for work.\n\nYou register once with a Basic BCeID or your BC Services Card, which takes about 10 minutes. Then you apply for the service you want. Use the same ID each time you sign in.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfSocialDevelopmentAndPovertyReduction],
    addressee: ['workers-and-job-seekers'],
    spatial: ['british-columbia'],
    isGroupedBy: ['finding-or-losing-a-job'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Register, sign in and apply for WorkBC services.' },
        sdg: { accessURL: 'https://apply.workbc.ca' },
      },
      {
        type: 'online',
        description: { en: 'Learn about the services WorkBC Centres offer.' },
        sdg: { accessURL: 'https://www.workbc.ca/get-support/workbc-centre-services' },
      },
      {
        type: 'mobile-app',
        description: { en: 'The WorkBC app for iOS and Android connects to Online Employment Services.' },
        sdg: { accessURL: 'https://mobile.es.workbc.ca/' },
      },
      {
        type: 'in-person',
        description: { en: 'Visit a WorkBC Centre for help registering or to use its services. Hours vary by centre.' },
        sdg: { accessURL: 'https://apply.workbc.ca/Home/Support' },
      },
    ],
    holdsRequirement: [
      {
        type: 'citizenship-or-immigration-status',
        description: { en: 'For WorkBC Employment Services, you must be legally allowed to work in B.C.' },
      },
      {
        type: 'employment',
        description: {
          en: 'For WorkBC Employment Services, you must be unemployed or underemployed. This can include working less than 20 hours a week on average while you look for full-time work, or having a layoff notice.',
        },
      },
      {
        type: 'employment',
        description: {
          en: 'You may also qualify if your job is unlikely to last and has irregular hours, or if your pay is unreliable and too low to support you or your family.',
        },
      },
      {
        type: 'age',
        description: { en: "To use the website, you must be 19 or older, or have your parent or guardian's consent." },
      },
      {
        type: 'other',
        description: {
          en: 'Apprentice and assistive technology services have their own rules. Check the service before you apply.',
        },
      },
    ],
    hasInputType: [
      {
        description: { en: 'One of two ways to sign in. You can apply for a Basic BCeID online.' },
        sdg: { customName: { en: 'Basic BCeID' } },
      },
      {
        type: 'bc-services-card',
        description: {
          en: 'The other way to sign in. You also need the BC Services Card app set up on your mobile device.',
        },
      },
      {
        type: 'social-insurance-number',
        description: { en: 'You need your SIN and birth date to register.' },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'Online Employment Services account' },
        description: { en: 'Lets you apply for WorkBC services and message WorkBC Centre staff.' },
      },
      {
        type: 'record-or-document',
        name: { en: 'Personal action plan' },
        description: { en: 'You can view your plan in your account.' },
      },
    ],
    contactPoint: [
      {
        contactPage: 'https://apply.workbc.ca/Home/Support',
        openingHours: {
          en: 'Send a message for help with registering or signing in. You get a reply within 1 business day.',
        },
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
