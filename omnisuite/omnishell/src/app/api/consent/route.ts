import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    
    // Validate the request body
    const { consent_type, consent_given, timestamp } = body
    
    if (!consent_type || typeof consent_given !== 'boolean' || !timestamp) {
      return NextResponse.json(
        { error: 'Invalid request body' },
        { status: 400 }
      )
    }

    // Here you would typically save to your database
    // For now, we'll just log the consent (in production, you'd save to your database)
    console.log('Consent received:', {
      consent_type,
      consent_given,
      timestamp,
      user_agent: request.headers.get('user-agent'),
      ip: request.ip || request.headers.get('x-forwarded-for')
    })

    // Example database save (you'd need to implement this with your actual database)
    /*
    const consentRecord = {
      user_id: request.user?.id || 'anonymous', // You'd get this from authentication
      consent_type,
      consent_given,
      timestamp: new Date(timestamp),
      created_at: new Date(),
      user_agent: request.headers.get('user-agent'),
      ip_address: request.ip || request.headers.get('x-forwarded-for')
    }
    
    await db.insert(consentRecord).into('user_consent')
    */

    return NextResponse.json({
      success: true,
      message: 'Consent recorded successfully',
      data: {
        consent_type,
        consent_given,
        timestamp
      }
    })

  } catch (error) {
    console.error('Error processing consent:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    // This endpoint could be used to check if a user has given consent
    // For now, we'll just return a method not allowed
    
    return NextResponse.json(
      { error: 'Method not allowed' },
      { status: 405 }
    )
  } catch (error) {
    console.error('Error checking consent:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}