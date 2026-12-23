import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const educationplannerbc: ImportedService = {
  id: '1620d155-a0fb-4cf2-b085-7478bd6e6940',
  content: {
    name: { en: 'EducationPlannerBC' },
    description: {
      en: "EducationPlannerBC is B.C.'s application service for public universities, colleges and institutes. You can use one account to apply to more than one school.\n\nYou can also use the website to:\n\n- search for programs and careers\n- check admission requirements\n- learn about paying for your education\n\nAfter you apply, the school handles your application. To change an application you already submitted, contact the school's admissions office.",
    },
    hasCompetentAuthority: [
      ORGANIZATIONS.educationplannerbc,
      ORGANIZATIONS.ministryOfPostSecondaryEducationAndFutureSkills,
    ],
    addressee: ['students'],
    spatial: ['british-columbia'],
    isGroupedBy: ['going-to-school'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Create an account or sign in to apply to a school.' },
        sdg: { accessURL: 'https://apply.educationplannerbc.ca/' },
      },
      {
        type: 'online',
        description: { en: 'Search for programs and plan your education.' },
        sdg: { accessURL: 'https://www.educationplannerbc.ca/' },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'You need one of these to create an account. Use a personal email address, because school addresses often stop working after you graduate. Confirm your account by email before you submit an application.',
        },
        sdg: { customName: { en: 'Email address or BC Services Card' } },
      },
      {
        description: { en: 'Your legal name, date of birth, language, citizenship and contact details.' },
        sdg: { customName: { en: 'Personal and contact information' } },
      },
      {
        description: { en: 'The high school and any post-secondary schools you attended.' },
        sdg: { customName: { en: 'Education history' } },
      },
      {
        description: { en: 'Optional, but recommended.' },
        sdg: { customName: { en: 'Personal Education Number (PEN)' } },
      },
      {
        description: { en: 'The program and the term or start date you want for each application.' },
        sdg: { customName: { en: 'Program and start date' } },
      },
      {
        description: {
          en: "For the school's application fee. Visa and Mastercard credit cards are widely accepted. Few schools accept debit cards.",
        },
        sdg: { customName: { en: 'Payment card' } },
      },
      {
        description: {
          en: 'Each school decides what it needs. You order B.C. high school transcripts through the StudentTranscripts Service.',
        },
        sdg: { customName: { en: 'Transcripts and other admission documents' } },
      },
    ],
    hasCost: [
      {
        description: {
          en: 'EducationPlannerBC does not charge a fee. Each school sets its own application fee, which you pay to the school when you apply.',
        },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'Submitted application' },
        description: {
          en: 'You see a message on screen, get a receipt by email and find the application under Submitted Applications in your account.',
        },
      },
      {
        type: 'information',
        name: { en: 'Program and career information' },
      },
    ],
    contactPoint: [
      {
        hasEmail: 'support@educationplannerbc.ca',
        contactPage: 'https://educationplannerbc.ca/contact-us',
        openingHours: {
          en: 'Monday to Friday, Pacific Time, except statutory holidays. Replies usually take 1 to 2 business days.',
        },
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'depends',
        hasInputType: 'listed',
        hasCost: 'listed',
      },
    },
  },
};
