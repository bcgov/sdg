/** A service as the portal's fixed list held it. */
export interface ImportedService {
  id: string;
  name: string;
  description: string;
  links: { homepage: string; apply?: string };
}

/** The 29 services the portal listed before staff could write guides, unchanged (R31). */
export const IMPORTED_SERVICES: readonly ImportedService[] = [
  {
    id: '91bf0155-6bc6-47d9-9b01-6c0139b287a3',
    name: 'Evacuee Registration and Assistance',
    description: 'Register for support in the event of an emergency or evacuation.',
    links: {
      homepage: 'https://ess.gov.bc.ca',
    },
  },
  {
    id: 'b8c4e1f0-7a2d-4e9b-8c3f-5a1d9e2b4c6f',
    name: 'Change your address',
    description: "Tell us once and we'll update your address with the B.C. programs that have it.",
    links: {
      homepage:
        'https://www2.gov.bc.ca/gov/content/governments/government-id/bc-services-card/your-card/change-personal-information#address',
      apply: 'https://addresschange.gov.bc.ca/',
    },
  },
  {
    id: 'be7bd825-aaae-49b4-8f45-80d1edfdfd7e',
    name: 'Health Gateway',
    description:
      'View your BC health records including immunizations, lab results, imaging reports, medications, BC Cancer Screening letters and more.',
    links: {
      homepage: 'https://www.healthgateway.gov.bc.ca',
    },
  },
  {
    id: '49d107d3-abc3-4ec9-945f-8ad257e0d4ca',
    name: 'AccessMyHealth',
    description:
      'View your health information, records, and appointments from Vancouver Coastal Health, Providence Health Care and Provincial Health Services Authority.',
    links: {
      homepage: 'https://www.accessmyhealth.ca',
    },
  },
  {
    id: 'fd07a4e6-d934-4a31-b5b1-0305606de956',
    name: 'Canada Revenue Agency - CRA Account',
    description: 'View and manage your personal and business tax and benefit information, and represent others online.',
    links: {
      homepage: 'https://www.canada.ca/en/revenue-agency/services/e-services/cra-login-services.html',
    },
  },
  {
    id: '6026e08d-9e0f-4ff5-95fc-07d8aef97bf3',
    name: 'My Service Canada Account',
    description: 'Access programs and benefits from Employment and Social Development Canada.',
    links: {
      homepage: 'https://www.canada.ca/en/employment-social-development/services/my-account/access.html',
    },
  },
  {
    id: 'faac48e1-2d5d-4358-ae64-4edd0e1e5476',
    name: 'StudentAid BC',
    description:
      'Assess your eligibility for grants, loans, and other student financial aid programs for post-secondary education.',
    links: {
      homepage: 'https://studentaidbc.ca/',
    },
  },
  {
    id: 'f7b4e31b-f13f-4d3b-911d-2b695f2a136d',
    name: 'ICBC Online Services',
    description: 'Renew or estimate your personal auto insurance. Or file a claim.',
    links: {
      homepage: 'https://www.icbc.com/',
    },
  },
  {
    id: '54f9353c-12c0-4301-95a4-8fbe15a6f103',
    name: 'WorkSafeBC',
    description: 'Access your WorkSafeBC online services account.',
    links: {
      homepage: 'https://op.online.worksafebc.com',
    },
  },
  {
    id: 'aea42cb9-2de6-4ab1-a47e-70abe2df63db',
    name: 'BC Parks Day-Use Pass',
    description:
      'Register for a BC Parks account to reserve day-use passes in popular parks including; Golden Ears, Joffre Lakes, Garibaldi and Mount Seymour.',
    links: {
      homepage: 'https://reserve.bcparks.ca',
    },
  },
  {
    id: '28f22026-1b41-4aac-a348-ef8a98467e1a',
    name: 'WILD',
    description:
      'Register for a Fish and Wildlife ID (FWID), buy freshwater fishing and hunting licences, apply for Limited Entry Hunting (LEH), submit applications and harvest reports, pay royalties and more.',
    links: {
      homepage: 'https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/wild-system/wild-login',
    },
  },
  {
    id: '5f69dc14-5534-4502-b335-a6d0e63ced07',
    name: 'ServiceBC - Book an Appointment',
    description: 'Book an appointment at a Service BC location near you.',
    links: {
      homepage: 'https://appointments.servicebc.gov.bc.ca/login',
    },
  },
  {
    id: '518df570-1cd8-4ca6-9b22-e7476543b0da',
    name: 'BC Registries',
    description: 'Search for records, start and maintain a business, manage personal property, and more.',
    links: {
      homepage: 'https://www.bcregistry.gov.bc.ca/',
    },
  },
  {
    id: '1620d155-a0fb-4cf2-b085-7478bd6e6940',
    name: 'EducationPlannerBC',
    description: "Access to education and career information. Apply to B.C.'s public post-secondary institutions.",
    links: {
      homepage: 'https://apply.educationplannerbc.ca/',
    },
  },
  {
    id: 'dc8c5bf9-f25e-4456-bd58-21a9a9021e75',
    name: 'Special Event Permits Online',
    description: 'Apply to serve or sell liquor at a special event.',
    links: {
      homepage: 'https://justice.gov.bc.ca/lcrb/sep',
    },
  },
  {
    id: 'e24bb3fb-b922-472a-845a-108c2810d699',
    name: 'Online Employment Services',
    description:
      'Find jobs and explore career options. Apply for services, upload documents and view your account information.',
    links: {
      homepage: 'https://apply.workbc.ca',
    },
  },
  {
    id: '1881bd05-268a-43d6-ac7c-b198cfcb2606',
    name: 'My BC Housing',
    description: 'Manage your Secondary Suite Incentive Program application and loan.',
    links: {
      homepage: 'https://www.bchousing.org/ssip',
    },
  },
  {
    id: 'f56d3068-60e7-4720-b61e-09923f6dee03',
    name: 'Billing & Payment Services',
    description:
      'Pay bills from Revenue Services of BC. For example health-related bills, overdue student loans, and other overdue payments.',
    links: {
      homepage: 'https://billing-and-payment.revenueservicesbc.gov.bc.ca/group/guest/home',
    },
  },
  {
    id: '9dd71381-106f-4592-9c59-766f0e02baae',
    name: 'Land Title and Survey Authority',
    description:
      "Make changes to a land title and order a current land title or plan with LTSA's online services for search, filing, and more.",
    links: {
      homepage: 'https://ltsa.ca/guides-for-making-changes-to-title/',
    },
  },
  {
    id: '7f7203c4-14e3-44ec-9188-16aa20ccde2f',
    name: 'Digital Building Permit',
    description: 'Simplify your building process with a streamlined, consistent approach across B.C. jurisdictions.',
    links: {
      homepage: 'https://buildingpermit.gov.bc.ca',
    },
  },
  {
    id: '390bac6a-8bf0-43e5-8a1f-64ad1368e3e4',
    name: 'Natural Resources Permit Connect Service',
    description: 'Apply for Navigator assistance with your provincial natural resource permits.',
    links: {
      homepage:
        'https://www2.gov.bc.ca/gov/content/industry/natural-resource-use/natural-resource-permits/permit-connect-bc',
    },
  },
  {
    id: 'a1f87566-3fff-410f-8f88-61b0b7615f06',
    name: 'Personal Freedom of Information Request',
    description: 'Submit a Personal FOI Request to get records electronically.',
    links: {
      homepage: 'https://foirequestform.gov.bc.ca/choose-identity',
    },
  },
  {
    id: '54f97566-7482-4ea9-9965-64728d968dd6',
    name: 'Island Health - MyHealth',
    description:
      'Enroll in MyHealth to access your Island Health lab results, medical imaging reports, clinical documentation and appointments.',
    links: {
      homepage: 'https://www.islandhealth.ca/our-services/virtual-care-services/myhealth/enroll-myhealth',
    },
  },
  {
    id: '0e401b66-ba16-47cb-8cac-52c4b4640d60',
    name: 'Public Guardian and Trustee: Private Committee Online Service',
    description: 'Submit regular accounting, documents and pay fees to the Public Guardian and Trustee.',
    links: {
      homepage: 'https://trustee.bc.ca',
    },
  },
  {
    id: '0542c900-8088-4964-a95a-af3526421f13',
    name: 'Public Guardian and Trustee: Referrals',
    description: 'Draft and send referrals to the Public Guardian and Trustee.',
    links: {
      homepage: 'https://trustee.bc.ca',
    },
  },
  {
    id: 'c6637b93-bf93-41f0-acd6-607f8759f07b',
    name: 'Saanich LIFE Application',
    description:
      'Apply for the Leisure Involvement for Everyone (LIFE) program to access recreation services in the District of Saanich (for low-income residents only).',
    links: {
      homepage: 'https://digital.saanich.ca/life/',
    },
  },
  {
    id: '6ea127ea-857a-4f69-828e-3ecb5fd3bed9',
    name: 'Health Career Access Program',
    description: 'Apply to be a health care support worker or manage your application.',
    links: {
      homepage: 'https://hcapparticipants.gov.bc.ca/',
    },
  },
  {
    id: 'd7b276a5-cbc7-4873-b47c-e0672c4ca78c',
    name: 'Court Services Online',
    description: 'Search court files or file court documents at any registry in British Columbia.',
    links: {
      homepage: 'https://justice.gov.bc.ca/cso',
    },
  },
  {
    id: '2690d808-71b9-4293-9510-fae615d4919f',
    name: 'Ministry of Education Student Access',
    description: 'Online way to get your Personal Education Number (PEN).',
    links: {
      homepage: 'https://getmypen.gov.bc.ca',
    },
  },
];
