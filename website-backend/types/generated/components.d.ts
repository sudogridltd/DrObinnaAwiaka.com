import type { Schema, Struct } from '@strapi/strapi';

export interface BookingBlockedDate extends Struct.ComponentSchema {
  collectionName: 'components_booking_blocked_dates';
  info: {
    description: 'A date with no bookings (holiday, travel, conference)';
    displayName: 'Blocked Date';
    icon: 'cross';
  };
  attributes: {
    date: Schema.Attribute.Date & Schema.Attribute.Required;
    reason: Schema.Attribute.String;
  };
}

export interface BookingOpeningHours extends Struct.ComponentSchema {
  collectionName: 'components_booking_opening_hours';
  info: {
    description: 'A block of time on a weekday when sessions can be booked (24h, e.g. 09:00\u201317:00)';
    displayName: 'Opening Hours';
    icon: 'clock';
  };
  attributes: {
    day: Schema.Attribute.Enumeration<
      [
        'Sunday',
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
      ]
    > &
      Schema.Attribute.Required;
    end: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'17:00'>;
    start: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'09:00'>;
  };
}

export interface CourseLesson extends Struct.ComponentSchema {
  collectionName: 'components_course_lessons';
  info: {
    description: 'One lesson: video (link or upload), notes and an optional attachment';
    displayName: 'Lesson';
    icon: 'play';
  };
  attributes: {
    attachment: Schema.Attribute.Media<'files' | 'images' | 'audios'>;
    durationMinutes: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
    isPreview: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    notes: Schema.Attribute.RichText;
    title: Schema.Attribute.String & Schema.Attribute.Required;
    video: Schema.Attribute.Media<'videos'>;
    videoUrl: Schema.Attribute.String;
  };
}

export interface CourseModule extends Struct.ComponentSchema {
  collectionName: 'components_course_modules';
  info: {
    description: 'A section of a course with its lessons';
    displayName: 'Course Module';
    icon: 'layer';
  };
  attributes: {
    lessons: Schema.Attribute.Component<'course.lesson', true>;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface LibraryAsset extends Struct.ComponentSchema {
  collectionName: 'components_library_assets';
  info: {
    description: 'A file or link the buyer gets: audio track, PDF, worksheet, video or link';
    displayName: 'Library Item';
    icon: 'file';
  };
  attributes: {
    description: Schema.Attribute.Text;
    durationMinutes: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
    file: Schema.Attribute.Media<'files' | 'images' | 'videos' | 'audios'>;
    kind: Schema.Attribute.Enumeration<
      ['audio', 'pdf', 'worksheet', 'video', 'link', 'file']
    > &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'pdf'>;
    title: Schema.Attribute.String & Schema.Attribute.Required;
    url: Schema.Attribute.String;
  };
}

export interface NavigationNavItem extends Struct.ComponentSchema {
  collectionName: 'components_navigation_nav_items';
  info: {
    description: 'A navigation menu item';
    displayName: 'Nav Item';
    icon: 'bulletList';
  };
  attributes: {
    isExternal: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    label: Schema.Attribute.String & Schema.Attribute.Required;
    order: Schema.Attribute.Integer;
    url: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface ProgrammeQuestion extends Struct.ComponentSchema {
  collectionName: 'components_programme_questions';
  info: {
    description: 'A question asked when someone registers';
    displayName: 'Registration Question';
    icon: 'question';
  };
  attributes: {
    label: Schema.Attribute.String & Schema.Attribute.Required;
    options: Schema.Attribute.Text;
    required: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    type: Schema.Attribute.Enumeration<['short-text', 'long-text', 'choice']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'short-text'>;
  };
}

export interface SectionsHero extends Struct.ComponentSchema {
  collectionName: 'components_sections_heroes';
  info: {
    description: 'Hero/banner section with title, subtitle and CTAs';
    displayName: 'Hero Section';
    icon: 'landscape';
  };
  attributes: {
    buttons: Schema.Attribute.Component<'shared.cta-button', true>;
    description: Schema.Attribute.Text;
    highlightedText: Schema.Attribute.String;
    image: Schema.Attribute.Media<'images'>;
    subtitle: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SharedAward extends Struct.ComponentSchema {
  collectionName: 'components_shared_awards';
  info: {
    description: 'An award or recognition received';
    displayName: 'Award';
    icon: 'trophy';
  };
  attributes: {
    issuer: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
    year: Schema.Attribute.Integer;
  };
}

export interface SharedBook extends Struct.ComponentSchema {
  collectionName: 'components_shared_books';
  info: {
    description: 'A published book by Dr. Obinna Awiaka';
    displayName: 'Book';
    icon: 'book';
  };
  attributes: {
    coverImage: Schema.Attribute.Media<'images'>;
    description: Schema.Attribute.Text;
    purchaseUrl: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SharedCtaButton extends Struct.ComponentSchema {
  collectionName: 'components_shared_cta_buttons';
  info: {
    description: 'A call-to-action button';
    displayName: 'CTA Button';
    icon: 'cursor';
  };
  attributes: {
    isExternal: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    text: Schema.Attribute.String & Schema.Attribute.Required;
    url: Schema.Attribute.String & Schema.Attribute.Required;
    variant: Schema.Attribute.Enumeration<
      ['primary', 'secondary', 'outline', 'ghost']
    > &
      Schema.Attribute.DefaultTo<'primary'>;
  };
}

export interface SharedDisabledDay extends Struct.ComponentSchema {
  collectionName: 'components_shared_disabled_days';
  info: {
    description: 'A day of the week to block from booking';
    displayName: 'Disabled Day';
    icon: 'calendar';
  };
  attributes: {
    day: Schema.Attribute.Enumeration<
      [
        'Sunday',
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
      ]
    > &
      Schema.Attribute.Required;
  };
}

export interface SharedFaq extends Struct.ComponentSchema {
  collectionName: 'components_shared_faqs';
  info: {
    description: 'A frequently asked question and its answer';
    displayName: 'FAQ';
    icon: 'question';
  };
  attributes: {
    answer: Schema.Attribute.Text & Schema.Attribute.Required;
    question: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SharedFeature extends Struct.ComponentSchema {
  collectionName: 'components_shared_features';
  info: {
    description: 'A feature or benefit item with title and description';
    displayName: 'Feature';
    icon: 'star';
  };
  attributes: {
    description: Schema.Attribute.Text;
    icon: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SharedMediaFeature extends Struct.ComponentSchema {
  collectionName: 'components_shared_media_features';
  info: {
    description: 'A press or media mention (podcast, article, interview, etc.)';
    displayName: 'Media Feature';
    icon: 'television';
  };
  attributes: {
    logo: Schema.Attribute.Media<'images'>;
    outlet: Schema.Attribute.String & Schema.Attribute.Required;
    title: Schema.Attribute.String & Schema.Attribute.Required;
    url: Schema.Attribute.String;
  };
}

export interface SharedOrderItem extends Struct.ComponentSchema {
  collectionName: 'components_shared_order_items';
  info: {
    description: 'A snapshot of a product at the time of purchase';
    displayName: 'Order Item';
    icon: 'shoppingCart';
  };
  attributes: {
    lineTotal: Schema.Attribute.Decimal & Schema.Attribute.Required;
    product: Schema.Attribute.Relation<'manyToOne', 'api::product.product'>;
    productSlug: Schema.Attribute.String;
    productTitle: Schema.Attribute.String & Schema.Attribute.Required;
    quantity: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<1>;
    unitPrice: Schema.Attribute.Decimal & Schema.Attribute.Required;
  };
}

export interface SharedSeo extends Struct.ComponentSchema {
  collectionName: 'components_shared_seos';
  info: {
    description: 'SEO metadata for pages';
    displayName: 'SEO';
    icon: 'search';
  };
  attributes: {
    canonicalURL: Schema.Attribute.String;
    keywords: Schema.Attribute.Text;
    metaDescription: Schema.Attribute.Text &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 160;
      }>;
    metaRobots: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'index, follow'>;
    metaTitle: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 60;
      }>;
    noIndex: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    openGraphDescription: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 200;
      }>;
    openGraphImage: Schema.Attribute.Media<'images'>;
    openGraphTitle: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 60;
      }>;
    structuredData: Schema.Attribute.JSON;
    twitterCardType: Schema.Attribute.Enumeration<
      ['summary', 'summary_large_image', 'app', 'player']
    > &
      Schema.Attribute.DefaultTo<'summary_large_image'>;
    twitterDescription: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 200;
      }>;
    twitterTitle: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 60;
      }>;
  };
}

export interface SharedSocialLink extends Struct.ComponentSchema {
  collectionName: 'components_shared_social_links';
  info: {
    description: 'A social media platform link';
    displayName: 'Social Link';
    icon: 'link';
  };
  attributes: {
    label: Schema.Attribute.String;
    platform: Schema.Attribute.Enumeration<
      [
        'instagram',
        'facebook',
        'twitter',
        'linkedin',
        'youtube',
        'tiktok',
        'website',
        'podcast',
      ]
    > &
      Schema.Attribute.Required;
    url: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SharedStat extends Struct.ComponentSchema {
  collectionName: 'components_shared_stats';
  info: {
    description: 'A single statistic with value and label';
    displayName: 'Stat';
    icon: 'chartPie';
  };
  attributes: {
    description: Schema.Attribute.String;
    label: Schema.Attribute.String & Schema.Attribute.Required;
    suffix: Schema.Attribute.String;
    value: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface SharedTextItem extends Struct.ComponentSchema {
  collectionName: 'components_shared_text_items';
  info: {
    description: 'A single text entry \u2014 used for features lists, tags, credentials, topics, time slots, etc.';
    displayName: 'Text Item';
    icon: 'quote';
  };
  attributes: {
    text: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

declare module '@strapi/strapi' {
  export module Public {
    export interface ComponentSchemas {
      'booking.blocked-date': BookingBlockedDate;
      'booking.opening-hours': BookingOpeningHours;
      'course.lesson': CourseLesson;
      'course.module': CourseModule;
      'library.asset': LibraryAsset;
      'navigation.nav-item': NavigationNavItem;
      'programme.question': ProgrammeQuestion;
      'sections.hero': SectionsHero;
      'shared.award': SharedAward;
      'shared.book': SharedBook;
      'shared.cta-button': SharedCtaButton;
      'shared.disabled-day': SharedDisabledDay;
      'shared.faq': SharedFaq;
      'shared.feature': SharedFeature;
      'shared.media-feature': SharedMediaFeature;
      'shared.order-item': SharedOrderItem;
      'shared.seo': SharedSeo;
      'shared.social-link': SharedSocialLink;
      'shared.stat': SharedStat;
      'shared.text-item': SharedTextItem;
    }
  }
}
