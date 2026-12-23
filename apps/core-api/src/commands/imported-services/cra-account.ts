import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const craAccount: ImportedService = {
  id: 'fd07a4e6-d934-4a31-b5b1-0305606de956',
  content: {
    name: { en: 'Canada Revenue Agency - CRA Account' },
    description: {
      en: 'Your CRA account lets you deal with the Canada Revenue Agency (CRA) online. You register once and use the same sign-in for your personal, business and representative accounts.\n\n- My Account: see and manage your personal tax and benefit information, apply for benefits and make payments.\n- My Business Account: see and update your business tax information, and file returns.\n- Represent a Client: manage tax information for a person, business or trust that has authorized you, such as a friend, family member or client.\n\nYou can sign in with your BC Services Card, your online banking details through a Sign-In Partner, or a CRA user ID and password.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.canadaRevenueAgency],
    addressee: ['everyone'],
    spatial: ['canada'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Sign in to your CRA account or register for one.' },
        openingHours: { en: 'Available 21 hours a day. Closed for maintenance from 3 am to 6 am Eastern Time.' },
        sdg: { accessURL: 'https://www.canada.ca/en/revenue-agency/services/e-services/cra-login-services.html' },
      },
      {
        type: 'online',
        description: { en: 'Read how to register and what to have ready.' },
        sdg: {
          accessURL:
            'https://www.canada.ca/en/revenue-agency/services/e-services/cra-login-services/register-cra-sign-in-services.html',
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'proof-of-identity',
        description: {
          en: 'You need a social insurance number (SIN). If you do not have one, the CRA also accepts a temporary tax number or an individual tax number.',
        },
      },
      {
        type: 'income',
        description: {
          en: 'To register with a Sign-In Partner or a CRA user ID and password, you need a recent income tax and benefit return that the CRA has assessed. You do not need a recent return if you register with a BC Services Card.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'To use My Business Account, you must be a business owner, such as a partner, director or officer. Your SIN must be linked to your business number.',
        },
      },
      {
        type: 'other',
        description: {
          en: "To see someone else's tax information, you must be their authorized representative and use Represent a Client. This includes friends and family.",
        },
      },
    ],
    hasInputType: [
      {
        type: 'social-insurance-number',
        description: {
          en: 'You need this for every way of registering. If you use your BC Services Card, it is the only number you need.',
        },
      },
      {
        description: {
          en: 'Only if you choose to register and sign in with it. You get access right away and do not need a security code by mail.',
        },
        sdg: { customName: { en: 'BC Services Card account' } },
      },
      {
        description: {
          en: 'Not needed with a BC Services Card. You enter your date of birth and amounts from the return you first filed, even if it was later reassessed.',
        },
        sdg: { customName: { en: 'Your most recent assessed tax return' } },
      },
      {
        description: {
          en: 'For the one-time passcode you enter when you sign in. Not needed with a BC Services Card.',
        },
        sdg: { customName: { en: 'Phone, authenticator app or passcode grid' } },
      },
      {
        description: {
          en: "Optional, and not needed with a BC Services Card. With a mobile device that has a camera, you can use accepted photo ID, such as a Canadian driver's licence, passport or permanent resident card, to get access right away. Otherwise, the CRA mails you a security code within 10 business days.",
        },
        sdg: { customName: { en: 'Government-issued photo ID' } },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'CRA account' },
        description: { en: 'One sign-in for your personal, business and representative tax accounts.' },
      },
      {
        type: 'information',
        name: { en: 'Your tax and benefit information' },
        description: {
          en: 'See and manage the information the CRA holds for you, your business or the people you represent.',
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-800-959-8281',
        contactPage: 'https://www.canada.ca/en/revenue-agency/corporate/contact-information.html',
        openingHours: { en: 'Monday to Friday, 8 am to 8 pm Eastern Time. Closed on public holidays.' },
        sdg: {
          purpose: { en: 'Personal accounts and sign-in help' },
        },
      },
      {
        hasTelephone: '1-800-959-5525',
        openingHours: { en: 'Monday to Friday, 8 am to 8 pm Eastern Time. Closed on public holidays.' },
        sdg: {
          purpose: { en: 'My Business Account and Represent a Client' },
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
