"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { 
  Building2, 
  Users, 
  TrendingUp, 
  Plus,
  Settings,
  MoreHorizontal,
  Activity,
  AlertTriangle
} from "lucide-react"

interface Tenant {
  id: string
  name: string
  domain: string
  user_count: number
  active_sessions: number
  risk_level: 'low' | 'medium' | 'high'
  status: 'active' | 'inactive' | 'pending'
  created_at: string
  plan: 'basic' | 'pro' | 'enterprise'
}

const mockTenants: Tenant[] = [
  {
    id: "1",
    name: "TechCorp Inc.",
    domain: "techcorp.com",
    user_count: 245,
    active_sessions: 189,
    risk_level: "low",
    status: "active",
    created_at: "2023-01-15",
    plan: "enterprise"
  },
  {
    id: "2",
    name: "StartupXYZ",
    domain: "startupxyz.io",
    user_count: 52,
    active_sessions: 41,
    risk_level: "medium",
    status: "active",
    created_at: "2023-06-20",
    plan: "pro"
  },
  {
    id: "3",
    name: "Global Solutions",
    domain: "globalsolutions.co",
    user_count: 1200,
    active_sessions: 892,
    risk_level: "high",
    status: "active",
    created_at: "2022-11-10",
    plan: "enterprise"
  },
  {
    id: "4",
    name: "Digital Agency",
    domain: "digitalagency.net",
    user_count: 34,
    active_sessions: 12,
    risk_level: "low",
    status: "inactive",
    created_at: "2023-03-05",
    plan: "basic"
  }
]

const getStatusColor = (status: string) => {
  switch (status) {
    case "active": return "bg-green-100 text-green-800 border-green-200"
    case "inactive": return "bg-gray-100 text-gray-800 border-gray-200"
    case "pending": return "bg-yellow-100 text-yellow-800 border-yellow-200"
    default: return "bg-gray-100 text-gray-800 border-gray-200"
  }
}

const getRiskColor = (riskLevel: string) => {
  switch (riskLevel) {
    case "high": return "bg-red-100 text-red-800 border-red-200"
    case "medium": return "bg-yellow-100 text-yellow-800 border-yellow-200"
    case "low": return "bg-green-100 text-green-800 border-green-200"
    default: return "bg-gray-100 text-gray-800 border-gray-200"
  }
}

const getPlanColor = (plan: string) => {
  switch (plan) {
    case "enterprise": return "bg-purple-100 text-purple-800 border-purple-200"
    case "pro": return "bg-blue-100 text-blue-800 border-blue-200"
    case "basic": return "bg-gray-100 text-gray-800 border-gray-200"
    default: return "bg-gray-100 text-gray-800 border-gray-200"
  }
}

export default function Tenants() {
  const [tenants] = useState<Tenant[]>(mockTenants)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Tenants</h1>
          <p className="text-muted-foreground">
            Manage organizations and their analytics data
          </p>
        </div>
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          Add Tenant
        </Button>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Tenants</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{tenants.length}</div>
            <p className="text-xs text-muted-foreground">
              {tenants.filter(t => t.status === 'active').length} active
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Users</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {tenants.reduce((acc, tenant) => acc + tenant.user_count, 0).toLocaleString()}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Sessions</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {tenants.reduce((acc, tenant) => acc + tenant.active_sessions, 0).toLocaleString()}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">High Risk Tenants</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {tenants.filter(t => t.risk_level === 'high').length}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tenants List */}
      <Card>
        <CardHeader>
          <CardTitle>Organization Overview</CardTitle>
          <CardDescription>
            View and manage all tenant organizations
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {tenants.map((tenant) => (
              <div key={tenant.id} className="border rounded-lg p-4 hover:bg-muted/50 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                        <Building2 className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <h3 className="font-semibold">{tenant.name}</h3>
                        <p className="text-sm text-muted-foreground">{tenant.domain}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Badge variant="outline" className={getStatusColor(tenant.status)}>
                        {tenant.status}
                      </Badge>
                      <Badge variant="outline" className={getRiskColor(tenant.risk_level)}>
                        {tenant.risk_level} risk
                      </Badge>
                      <Badge variant="outline" className={getPlanColor(tenant.plan)}>
                        {tenant.plan}
                      </Badge>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-6">
                    <div className="text-right">
                      <div className="text-sm font-medium">{tenant.user_count.toLocaleString()}</div>
                      <div className="text-xs text-muted-foreground">users</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-medium">{tenant.active_sessions.toLocaleString()}</div>
                      <div className="text-xs text-muted-foreground">active</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-medium">
                        {Math.round((tenant.active_sessions / tenant.user_count) * 100)}%
                      </div>
                      <div className="text-xs text-muted-foreground">engagement</div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm">
                        <TrendingUp className="h-4 w-4 mr-2" />
                        Analytics
                      </Button>
                      <Button variant="ghost" size="sm">
                        <Settings className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="sm">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
                
                <div className="mt-3 pt-3 border-t">
                  <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>Created: {new Date(tenant.created_at).toLocaleDateString()}</span>
                    <span>Last activity: 2 hours ago</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}