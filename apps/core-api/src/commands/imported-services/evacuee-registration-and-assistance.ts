import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const evacueeRegistrationAndAssistance: ImportedService = {
  id: '91bf0155-6bc6-47d9-9b01-6c0139b287a3',
  content: {
    name: { en: 'Evacuee Registration and Assistance' },
    description: {
      en: "If you have to leave your home because of an emergency, Emergency Support Services (ESS) may help with basic needs for a short time. This can include a place to stay, food, clothing and items such as toiletries. Support is decided case by case.\n\nUse the Evacuee Registration and Assistance (ERA) tool to create your profile. You can do this before an emergency, so it is easier to get help later. A profile doesn't mean you will get support. If you are evacuated, you also need to register and have your needs assessed.\n\nIf you are under an evacuation order, leave first and follow the instructions from your First Nation or local government. The way you register can differ by community. If you have home or tenant insurance, contact your insurer, since most policies cover living costs during an evacuation.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfPublicSafetyAndSolicitorGeneral],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    isGroupedBy: ['emergency-or-evacuation'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Create your profile, or log in and register if you have been evacuated.' },
        sdg: { accessURL: 'https://ess.gov.bc.ca' },
      },
      {
        type: 'online',
        description: { en: 'Read about when support is offered and what it covers.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/safety/emergency-management/preparedbc/evacuation-recovery/ess-how',
        },
      },
      {
        type: 'in-person',
        description: {
          en: "Go to the reception centre named in your evacuation order. Responders can register you there, even if you can't use the BC Services Card app.",
        },
      },
      {
        type: 'phone',
        description: {
          en: 'Call the BC Evacuee Helpline at 1-800-387-4258 for information and help with your profile and online registration.',
        },
        openingHours: { en: '7:30 am to 5 pm. Hours can change.' },
      },
    ],
    holdsRequirement: [
      {
        type: 'residency',
        description: {
          en: "Your main home is in an area under an evacuation order, or an emergency or disaster has made it unsafe to live in. Some people under an evacuation alert may also get help. Visitors who can't leave the area may get help in some cases.",
        },
      },
      {
        type: 'other',
        description: {
          en: "You need help right away with basic needs. If you can support yourself for the first 72 hours, you aren't eligible.",
        },
      },
      {
        type: 'other',
        description: { en: "You can't readily use insurance to cover your needs." },
      },
      {
        type: 'other',
        description: {
          en: "You register before you pay for things yourself. Support isn't backdated if you met your own needs before you registered.",
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: "You need the app to register online. Your address comes from the app and you can't change it in the tool. If it isn't the address you were evacuated from, go to a reception centre.",
        },
        sdg: { customName: { en: 'BC Services Card app' } },
      },
      {
        description: { en: 'You may be asked for photo ID at a reception centre, if you have it.' },
        sdg: { customName: { en: 'Photo ID' } },
      },
      {
        description: { en: 'Needed only if you are eligible and want support by Interac e-Transfer.' },
        sdg: { customName: { en: 'Online bank account and email address' } },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'Evacuee profile' },
        description: { en: 'Your profile in the ERA tool, which you can use to ask for support if you are evacuated.' },
      },
      {
        type: 'payment-or-benefit',
        name: { en: 'Emergency support' },
        description: {
          en: 'If you are eligible, short-term help with basic needs, by Interac e-Transfer or referral.',
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-800-387-4258',
        contactPage: 'https://ess.gov.bc.ca',
        openingHours: { en: '7:30 am to 5 pm. Hours can change.' },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Emergency and Disaster Management Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/23037',
      },
      {
        name: { en: 'Emergency and Disaster Management Regulation' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/235_2023',
      },
      {
        name: { en: 'Evacuee Living Assistance Policy (5.03)' },
        url: 'https://www2.gov.bc.ca/assets/gov/public-safety-and-emergency-services/emergency-preparedness-response-recovery/embc/policies/503_evacuee_living_assistance_policy.pdf',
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
