import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const islandHealthMyhealth: ImportedService = {
  id: '54f97566-7482-4ea9-9965-64728d968dd6',
  content: {
    name: { en: 'Island Health - MyHealth' },
    description: {
      en: "MyHealth lets you see some of your Island Health health information online. You can sign up if you have had care at an Island Health location. You do not need a referral.\n\nYou can:\n- view and download lab results and imaging reports\n- read visit summaries, when available\n- check the date, time and place of appointments booked through Island Health's scheduling system\n- get messages and fill in forms before a visit, at clinics that take part\n- view another person's information, if you have approved access\n\nNot every result is shown. Results from labs outside Island Health and from provincial screening programs do not appear. Imaging results appear 4 days, and pathology results 7 days, after your health care provider can see them. You cannot book, change or cancel appointments in MyHealth.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.islandHealth],
    addressee: ['everyone'],
    spatial: ['vancouver-island-and-coast'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Follow the steps to create a MyHealth account, or sign in if you have one.' },
        sdg: { accessURL: 'https://www.islandhealth.ca/myhealth/enroll' },
      },
      {
        type: 'online',
        description: { en: "Ask for access to another person's account, or remove someone's access to yours." },
        sdg: { accessURL: 'https://www.islandhealth.ca/myhealth/access-account' },
      },
      {
        type: 'phone',
        description: {
          en: 'Call the MyHealth Virtual Enrollment Line at 1-844-844-2219 to sign up. Have your BC Services Card ready.',
        },
        openingHours: { en: 'Every day, 8:30 am to 4:30 pm, including statutory holidays' },
      },
      {
        type: 'in-person',
        description: {
          en: "Sign up at a lab or medical imaging location, or at the main admitting desk of an Island Health hospital. You can also drop off a form about access to another person's account at the main admitting desk.",
        },
      },
      {
        type: 'email',
        description: {
          en: "Send a completed form about access to another person's account to MyHealth@islandhealth.ca.",
        },
      },
      {
        type: 'mail',
        description: {
          en: "Send a completed form about access to another person's account to: Health Records Department, Victoria General Hospital, 1 Hospital Way, Victoria, BC V8Z 6R5.",
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'age',
        description: {
          en: 'You must be 19 or older to sign up on your own. If you are 12 to 18, a doctor or nurse practitioner can help you ask for your own account.',
        },
      },
      {
        type: 'other',
        description: { en: 'You must have had care at an Island Health location.' },
      },
      {
        type: 'family-or-relationship',
        description: {
          en: 'A parent or legal guardian can ask for access to the account of a child under 12. You need your own MyHealth account first. Your access ends when the child turns 12. You can then ask again if they agree.',
        },
      },
      {
        type: 'family-or-relationship',
        description: {
          en: 'To view the account of a person 12 or older, you need their agreement. There are exceptions if you are legally allowed to act for an adult, or if a health care provider has decided that a youth cannot make their own health care decisions.',
        },
      },
    ],
    hasInputType: [
      {
        type: 'bc-services-card',
        description: { en: 'Used to confirm your identity when you sign up by phone.' },
      },
      {
        description: { en: 'You need the app on your phone or tablet to sign up online.' },
        sdg: { customName: { en: 'BC Services Card app' } },
      },
      {
        description: {
          en: 'Each account needs a different email address. Your invitation to activate the account is sent there.',
        },
        sdg: { customName: { en: 'Your own email address' } },
      },
      {
        description: {
          en: "Only needed if you want to view another person's information. Include supporting documents if a youth aged 12 to 18 cannot make their own health care decisions.",
        },
        sdg: { customName: { en: "Request form for access to another person's account" } },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'MyHealth account' },
        description: { en: 'You get an email invitation to activate your account.' },
      },
      {
        type: 'record-or-document',
        name: { en: 'Your Island Health results and reports' },
        description: { en: 'You can view and download the results and reports that are available.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-800-249-1024',
        contactPage: 'https://www.islandhealth.ca/myhealth',
        openingHours: { en: '24 hours a day, 7 days a week.' },
        sdg: {
          purpose: { en: 'MyHealth Help Desk: signing in or using your account, toll-free' },
        },
      },
      {
        hasTelephone: '1-844-844-2219',
        contactPage: 'https://www.islandhealth.ca/myhealth/enroll',
        openingHours: { en: 'Every day, 8:30 am to 4:30 pm, including statutory holidays.' },
        sdg: {
          purpose: { en: 'Virtual Enrollment Line: signing up' },
        },
      },
      {
        hasEmail: 'MyHealth@islandhealth.ca',
        contactPage: 'https://www.islandhealth.ca/myhealth',
        openingHours: { en: 'Monday to Friday, 8 am to 4 pm, including statutory holidays.' },
        sdg: {
          purpose: { en: 'Questions about your health record' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Freedom of Information and Protection of Privacy Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96165_00',
      },
      {
        name: { en: 'Infants Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96223_01',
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
