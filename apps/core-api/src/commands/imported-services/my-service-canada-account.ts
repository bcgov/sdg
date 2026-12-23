import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const myServiceCanadaAccount: ImportedService = {
  id: '6026e08d-9e0f-4ff5-95fc-07d8aef97bf3',
  content: {
    name: { en: 'My Service Canada Account' },
    description: {
      en: 'My Service Canada Account (MSCA) is a secure online account for federal benefits and services. Once you sign in, you can:\n\n- check your Employment Insurance (EI) claim, payments and records of employment\n- apply for Canada Pension Plan (CPP) and Old Age Security (OAS) benefits and check your application\n- apply for the Canadian Dental Care Plan and see your letters\n- see and print your Social Insurance Number (SIN)\n- see tax slips for benefits such as EI, CPP and OAS\n- get to your student loan and apprentice loan accounts\n\nYou can sign in with your BC Services Card, your online banking details or a GCKey username and password. Use the same option each time.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.serviceCanada],
    addressee: ['everyone'],
    spatial: ['canada'],
    isGroupedBy: ['finding-or-losing-a-job', 'retiring', 'death-of-a-family-member'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Sign in to your account.' },
        sdg: { accessURL: 'https://www.canada.ca/en/employment-social-development/services/my-account/access.html' },
      },
      {
        type: 'online',
        description: { en: 'Create an account and check what you need to register.' },
        sdg: {
          accessURL: 'https://www.canada.ca/en/employment-social-development/services/my-account/registration.html',
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'age',
        description: { en: 'You must be at least 12 years old.' },
      },
      {
        type: 'other',
        description: { en: 'You can only create and use an account for yourself. No one can do it for you.' },
      },
      {
        type: 'other',
        description: { en: 'Each benefit you reach through the account has its own rules.' },
      },
    ],
    hasInputType: [
      {
        description: { en: 'If you register this way, you only need your provincial sign-in information.' },
        sdg: { customName: { en: 'BC Services Card account' } },
      },
      {
        type: 'social-insurance-number',
        description: {
          en: 'If you register with your bank or GCKey. You can use the registration number on your birth certificate or your unique client identifier from Immigration, Refugees and Citizenship Canada instead.',
        },
      },
      {
        description: {
          en: 'If you do not register with your BC Services Card. You can sign up for a GCKey when you register.',
        },
        sdg: { customName: { en: 'Online banking sign-in or GCKey' } },
      },
      {
        description: {
          en: 'If you register with your bank or GCKey, use one of these: the Interac verification service with a participating bank, a personal access code (PAC), or your SIN application number. A PAC you request online comes by mail in 5 to 10 business days. You can also get one in person at a Service Canada office.',
        },
        sdg: { customName: { en: 'A way to verify your identity' } },
      },
      {
        description: { en: 'For the security code you enter when you sign in with your bank or GCKey.' },
        sdg: { customName: { en: 'Phone, authenticator app or passcode grid' } },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'My Service Canada Account' },
        description: { en: 'Online access to your federal benefits and services.' },
      },
      {
        type: 'information',
        name: { en: 'Your benefit information' },
        description: {
          en: 'Application status, payments, letters and tax slips. What you see depends on the benefit.',
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-866-279-5238',
        openingHours: { en: 'Monday to Friday, 8:30 am to 4:30 pm local time. Closed on civic holidays.' },
        sdg: {
          purpose: { en: 'Account locked because of the security code' },
        },
      },
      {
        hasTelephone: '1-800-622-6232',
        contactPage: 'https://www.canada.ca/en/contact/contact-1-800-o-canada.html',
        openingHours: { en: 'Monday to Friday, 8 am to 5 pm local time. Closed on statutory holidays.' },
        sdg: {
          purpose: { en: 'General questions (1 800 O-Canada)' },
        },
      },
      {
        hasTelephone: '1-800-926-9105',
        sdg: {
          purpose: { en: 'General questions, TTY (1 800 O-Canada)' },
        },
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
      },
    },
  },
};
