"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { 
  Brain, 
  Clock, 
  AlertTriangle, 
  Mail, 
  Search,
  Filter,
  Download
} from "lucide-react"

interface TeamInsight {
  user_id: string
  user_name: string
  user_email: string
  hours_worked: number
  after_hours: number
  risk_level: 'low' | 'medium' | 'high'
  score: number
  triggers: string[]
}

const mockInsights: TeamInsight[] = [
  {
    user_id: "1",
    user_name: "Sarah Johnson",
    user_email: "sarah@company.com",
    hours_worked: 52,
    after_hours: 15,
    risk_level: "high",
    score: 85,
    triggers: ["high_hours_over_50", "high_hours_with_excessive_after_hours"]
  },
  {
    user_id: "2",
    user_name: "Mike Chen",
    user_email: "mike@company.com",
    hours_worked: 48,
    after_hours: 12,
    risk_level: "medium",
    score: 65,
    triggers: ["high_hours_with_excessive_after_hours"]
  },
  {
    user_id: "3",
    user_name: "Emily Davis",
    user_email: "emily@company.com",
    hours_worked: 42,
    after_hours: 5,
    risk_level: "low",
    score: 25,
    triggers: []
  },
  {
    user_id: "4",
    user_name: "Alex Rodriguez",
    user_email: "alex@company.com",
    hours_worked: 55,
    after_hours: 18,
    risk_level: "high",
    score: 90,
    triggers: ["high_hours_over_50", "high_hours_with_excessive_after_hours"]
  }
]

const getRiskColor = (riskLevel: string) => {
  switch (riskLevel) {
    case "high": return "bg-red-100 text-red-800 border-red-200"
    case "medium": return "bg-yellow-100 text-yellow-800 border-yellow-200"
    case "low": return "bg-green-100 text-green-800 border-green-200"
    default: return "bg-gray-100 text-gray-800 border-gray-200"
  }
}

export default function Insights() {
  const [insights] = useState<TeamInsight[]>(mockInsights)
  const [selectedUser, setSelectedUser] = useState<string | null>(null)

  const handleWellnessCheck = (userId: string, userName: string) => {
    // This would make an API call to trigger wellness check
    alert(`Wellness check triggered for ${userName}`)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Team Insights</h1>
          <p className="text-muted-foreground">
            Monitor team activity, burnout risks, and wellness metrics
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm">
            <Filter className="h-4 w-4 mr-2" />
            Filter
          </Button>
          <Button variant="outline" size="sm">
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Team Members</CardTitle>
            <Brain className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{insights.length}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Hours/Week</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {Math.round(insights.reduce((acc, insight) => acc + insight.hours_worked, 0) / insights.length)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">High Risk</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {insights.filter(i => i.risk_level === 'high').length}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">After Hours</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {Math.round(insights.reduce((acc, insight) => acc + insight.after_hours, 0) / insights.length)}h
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search and Filter */}
      <Card>
        <CardHeader>
          <CardTitle>Team Members</CardTitle>
          <CardDescription>
            View detailed insights for each team member
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search team members..."
                className="w-full pl-10 pr-4 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          {/* Team Insights Table */}
          <div className="space-y-4">
            {insights.map((insight) => (
              <div key={insight.user_id} className="border rounded-lg p-4 hover:bg-muted/50 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div>
                      <h3 className="font-semibold">{insight.user_name}</h3>
                      <p className="text-sm text-muted-foreground">{insight.user_email}</p>
                    </div>
                    <Badge variant="outline" className={getRiskColor(insight.risk_level)}>
                      {insight.risk_level.toUpperCase()} RISK
                    </Badge>
                  </div>
                  
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-sm font-medium">{insight.hours_worked}h</div>
                      <div className="text-xs text-muted-foreground">total hours</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-medium">{insight.after_hours}h</div>
                      <div className="text-xs text-muted-foreground">after hours</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-medium">{insight.score}/100</div>
                      <div className="text-xs text-muted-foreground">risk score</div>
                    </div>
                    <Button 
                      size="sm" 
                      onClick={() => handleWellnessCheck(insight.user_id, insight.user_name)}
                      disabled={insight.risk_level === 'low'}
                    >
                      <Mail className="h-4 w-4 mr-2" />
                      Check-in
                    </Button>
                  </div>
                </div>
                
                {insight.triggers.length > 0 && (
                  <div className="mt-3 pt-3 border-t">
                    <div className="flex flex-wrap gap-2">
                      {insight.triggers.map((trigger, index) => (
                        <Badge key={index} variant="secondary" className="text-xs">
                          {trigger.replace(/_/g, ' ')}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}