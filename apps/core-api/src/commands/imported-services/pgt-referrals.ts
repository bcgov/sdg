import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const pgtReferrals: ImportedService = {
  id: '0542c900-8088-4964-a95a-af3526421f13',
  content: {
    name: { en: 'Public Guardian and Trustee: Referrals' },
    description: {
      en: "Tell the Public Guardian and Trustee (PGT) about someone who may need its help. Use the online forms to:\n- report concerns about an adult who has trouble making decisions about their money or legal affairs and has nobody else to help\n- refer the estate of someone who has died, when nobody is willing or able to handle it\n- ask for consent to a care facility admission, if you work for the facility or health authority\n\nYou don't need an account. If you create one, you can save a draft for up to 14 days. Download a copy before you submit, because you can't save one afterward.\n\nThe PGT reviews each referral and decides whether to act. Investigations about an adult often take more than six months.\n\nSome services have fees. The PGT doesn't charge for care facility admission decisions. If an investigation leads to the PGT managing an adult's affairs, or if it handles an estate, fees apply.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.publicGuardianAndTrusteeOfBritishColumbia],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    isGroupedBy: ['death-of-a-family-member'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Choose a referral form, or log in to finish a draft.' },
        sdg: { accessURL: 'https://www.trustee.bc.ca/referrals' },
      },
      {
        type: 'phone',
        description: {
          en: "If you can't use the online form, call 604-660-4507 about an adult or a care facility admission, or 604-660-4444 about an estate.",
        },
      },
      {
        type: 'email',
        description: {
          en: "If you can't use the online form, email AIS-PDS@trustee.bc.ca about an adult or a care facility admission, or estates@trustee.bc.ca about an estate.",
        },
      },
      {
        type: 'mail',
        description: {
          en: 'Use mail to ask the PGT to become a pension trustee. Send original documents to: Assessment and Investigation Services, 700-808 West Hastings Street, Vancouver BC V6C 3L3.',
        },
        sdg: { accessURL: 'https://www.trustee.bc.ca/adults/pension-trustee-services-incapable-adults' },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: {
          en: 'Concerns about an adult: the PGT investigates when the adult may not be mentally able to manage their finances, there is a specific, urgent or immediate need, and no other suitable person can act for them.',
        },
      },
      {
        type: 'other',
        description: {
          en: "Estates: anyone who learns of an estate that needs to be managed can refer it. Where possible, contact the executor, beneficiaries or heirs first. The PGT doesn't take on estates that can't cover funeral costs and its fees.",
        },
      },
      {
        type: 'health-or-disability',
        description: {
          en: 'Care facility admission: this form is for admissions managers. The adult must be 19 or older and found incapable of making the decision. Use it when no substitute decision maker is available and qualified, or when equally ranked ones disagree about who should decide.',
        },
      },
      {
        type: 'income',
        description: {
          en: "Pension trustee: the adult's only income must be federal pensions, and nobody else can take on the role. Other conditions apply.",
        },
      },
    ],
    hasInputType: [
      {
        description: {
          en: 'To report concerns about an adult, you must give your name, phone number and relationship to them. Your identity is protected from disclosure by law.',
        },
        sdg: { customName: { en: 'Your contact details' } },
      },
      {
        description: {
          en: 'Share what you know, such as their name, date of birth, address, family or friends, bank accounts and property. You can attach supporting documents.',
        },
        sdg: { customName: { en: 'Details about the person' } },
      },
      {
        description: { en: 'For an estate referral, if you have one.' },
        sdg: { customName: { en: 'Copy of the will' } },
      },
      {
        type: 'medical-form',
        description: {
          en: "Care facility admission: attach the Incapability Assessment Report. The PGT needs it to go ahead, unless a court order makes the PGT the adult's committee of person.",
        },
      },
      {
        description: {
          en: "Pension trustee requests only: the completed request form, a summary of the adult's situation, the original Certificate of Incapability completed by a doctor, and the adult's Social Insurance Number.",
        },
        sdg: { customName: { en: 'Pension trustee request package' } },
      },
      {
        description: { en: 'Only if you want an account to save drafts. You also need a valid email address.' },
        sdg: { customName: { en: 'BC Services Card Account' } },
      },
    ],
    produces: [
      {
        type: 'decision',
        name: { en: "The PGT's decision on your referral" },
        description: {
          en: 'The PGT decides whether to investigate, manage an estate or give consent. It does not take on every estate that is referred.',
        },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '604-660-4507',
        hasEmail: 'AIS-PDS@trustee.bc.ca',
        contactPage: 'https://www.trustee.bc.ca/contact-us',
        sdg: {
          purpose: { en: 'Concerns about an adult, or care facility admission: local number' },
        },
      },
      {
        hasTelephone: '1-877-511-4111',
        hasEmail: 'AIS-PDS@trustee.bc.ca',
        contactPage: 'https://www.trustee.bc.ca/contact-us',
        sdg: {
          purpose: { en: 'Concerns about an adult, or care facility admission: toll-free' },
        },
      },
      {
        hasTelephone: '604-660-4444',
        hasEmail: 'estates@trustee.bc.ca',
        contactPage: 'https://www.trustee.bc.ca/contact-us',
        openingHours: { en: 'Monday to Friday, 8:30 a.m. to 4:30 p.m.' },
        sdg: {
          purpose: { en: "Referring a deceased person's estate" },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Adult Guardianship Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96006_01',
      },
      {
        name: { en: 'Health Care (Consent) and Care Facility (Admission) Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96181_01',
      },
      {
        name: { en: 'Public Guardian and Trustee Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/96383_01',
      },
      {
        name: { en: 'Public Guardian and Trustee Fees Regulation' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/312_2000',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'depends',
      },
    },
  },
};
