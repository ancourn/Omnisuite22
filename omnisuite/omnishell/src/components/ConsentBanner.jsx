"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Shield, Info } from "lucide-react"

export default function ConsentBanner() {
  const [isVisible, setIsVisible] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    // Check if consent has already been given
    const consentGiven = localStorage.getItem('consent_given')
    if (!consentGiven || consentGiven !== 'true') {
      setIsVisible(true)
    }
  }, [])

  const handleAccept = async () => {
    setIsLoading(true)
    
    try {
      // Call API to save consent
      const response = await fetch('/api/consent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          consent_type: 'monitoring',
          consent_given: true,
          timestamp: new Date().toISOString()
        })
      })

      if (!response.ok) {
        throw new Error('Failed to save consent')
      }

      // Save to localStorage
      localStorage.setItem('consent_given', 'true')
      
      // Hide the banner
      setIsVisible(false)
      
    } catch (error) {
      console.error('Error saving consent:', error)
      // Still hide the banner and set localStorage even if API fails
      // This ensures the user doesn't see the banner repeatedly due to API issues
      localStorage.setItem('consent_given', 'true')
      setIsVisible(false)
    } finally {
      setIsLoading(false)
    }
  }

  const handleLearnMore = () => {
    // Open privacy documentation in a new tab
    window.open('/docs/privacy', '_blank')
  }

  if (!isVisible) {
    return null
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 bg-background border-t shadow-lg">
      <div className="container mx-auto px-4 py-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 flex-1">
            <div className="flex-shrink-0 mt-1">
              <Shield className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1">
              <p className="text-sm text-foreground leading-relaxed">
                We monitor login patterns to support well-being and security. You can opt out anytime.
              </p>
            </div>
          </div>
          
          <div className="flex flex-col sm:flex-row gap-2 flex-shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleLearnMore}
              className="flex items-center gap-2"
            >
              <Info className="h-4 w-4" />
              Learn More
            </Button>
            <Button
              size="sm"
              onClick={handleAccept}
              disabled={isLoading}
              className="flex items-center gap-2"
            >
              {isLoading ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  Accepting...
                </>
              ) : (
                'Accept'
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}