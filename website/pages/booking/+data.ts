import type { PageContextServer } from 'vike/types'
import { strapiClient } from '@/lib/strapi'
import { getBookableServices } from '@/lib/commerce'
import type { StrapiBookingPage, StrapiService } from '@/types/strapi'

export type BookingData = {
  bookingPage: StrapiBookingPage | null
  services: StrapiService[]
}

export async function data(_pageContext: PageContextServer): Promise<BookingData> {
  const [bookingPage, services] = await Promise.allSettled([
    strapiClient.getBookingPage(),
    getBookableServices(),
  ])
  return {
    bookingPage: bookingPage.status === 'fulfilled' ? bookingPage.value : null,
    services: services.status === 'fulfilled' ? services.value : [],
  }
}
