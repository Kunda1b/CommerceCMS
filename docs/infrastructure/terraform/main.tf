# CommerceCMS Infrastructure — Terraform Sketch
# This defines the core infrastructure for a single region.
# Multi-region would use Terragrunt or Pulumi for DRY configuration.

terraform {
  required_version = ">= 1.6"

  backend "s3" {
    bucket         = "commercecms-terraform-state"
    key            = "prod/eu-west-1/terraform.tfstate"
    region         = "eu-west-1"
    encrypt        = true
    dynamodb_table = "commercecms-terraform-locks"
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.5"
    }
  }
}

provider "aws" {
  region = var.aws_region
  tags = {
    Project     = "CommerceCMS"
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

# ============================================================
# VPC & NETWORKING
# ============================================================

module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.0"

  name = "commercecms-${var.environment}"
  cidr = "10.0.0.0/16"

  azs             = ["${var.aws_region}a", "${var.aws_region}b", "${var.aws_region}c"]
  private_subnets = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
  public_subnets  = ["10.0.101.0/24", "10.0.102.0/24", "10.0.103.0/24"]
  database_subnets = ["10.0.201.0/24", "10.0.202.0/24", "10.0.203.0/24"]

  enable_nat_gateway     = true
  single_nat_gateway     = var.environment != "prod"
  one_nat_gateway_per_az = var.environment == "prod"

  enable_dns_hostnames = true
  enable_dns_support   = true

  database_subnet_group_name = "commercecms-${var.environment}-db"
}

# ============================================================
# EKS CLUSTER
# ============================================================

module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.0"

  cluster_name    = "commercecms-${var.environment}"
  cluster_version = "1.30"

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  cluster_endpoint_public_access  = var.environment != "prod"
  cluster_endpoint_private_access = true

  # EKS managed node groups
  eks_managed_node_groups = {
    system = {
      instance_types = ["t3.medium"]
      min_size       = 3
      max_size       = 5
      desired_size   = 3
      subnet_ids     = module.vpc.private_subnets
      taints = {
        critical = {
          key    = "CriticalAddonsOnly"
          value  = "true"
          effect = "NO_SCHEDULE"
        }
      }
      tags = { NodeGroup = "system" }
    }

    services = {
      instance_types = ["t3.large"]
      min_size       = 5
      max_size       = 30
      desired_size   = 5
      subnet_ids     = module.vpc.private_subnets
      use_mixed_instances_policy = {
        instances_distribution = {
          on_demand_base_capacity = 3
          on_demand_percentage_above_base_capacity = 70
          spot_allocation_strategy = "capacity-optimized"
        }
      }
      tags = { NodeGroup = "services" }
    }
  }

  # Fargate profiles for search + media (compute-intensive)
  fargate_profiles = {
    search = {
      selectors = [
        { namespace = "commercecms", labels = { app = "search-query" } },
        { namespace = "commercecms", labels = { app = "search-indexer" } }
      ]
    }
  }

  cluster_addons = {
    coredns    = {}
    kube-proxy = {}
    vpc-cni    = {}
    aws-ebs-csi-driver = {}
  }
}

# ============================================================
# RDS POSTGRESQL
# ============================================================

resource "random_password" "db_password" {
  length  = 24
  special = false
}

module "aurora_postgresql" {
  source  = "terraform-aws-modules/rds-aurora/aws"
  version = "~> 8.0"

  name = "commercecms-${var.environment}"

  engine         = "aurora-postgresql"
  engine_version = "16.3"
  instance_class = var.db_instance_class

  instances = {
    writer = { instance_class = var.db_instance_class }
    reader1 = { instance_class = var.db_instance_class, promotion_tier = 1 }
    reader2 = { instance_class = var.db_instance_class, promotion_tier = 2 }
  }

  vpc_id               = module.vpc.vpc_id
  db_subnet_group_name = module.vpc.database_subnet_group_name

  allowed_security_groups = [module.eks.cluster_security_group_id]

  storage_encrypted   = true
  deletion_protection = var.environment == "prod"

  database_name = "commercecms"
  master_username = "cmsadmin"
  master_password = random_password.db_password.result

  backup_retention_period = 30
  preferred_backup_window = "03:00-04:00"

  enabled_cloudwatch_logs_exports = ["postgresql"]

  tags = { Service = "database" }
}

# ============================================================
# ELASTICACHE REDIS
# ============================================================

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id = "commercecms-${var.environment}"
  description         = "CommerceCMS Redis cache + queue"

  engine         = "redis"
  engine_version = "7.1"
  node_type      = var.redis_instance_type
  num_cache_clusters = var.environment == "prod" ? 3 : 2

  parameter_group_name = "default.redis7"
  port                 = 6379

  subnet_group_name = aws_elasticache_subnet_group.redis.name
  security_group_ids = [aws_security_group.redis.id]

  automatic_failover_enabled = var.environment == "prod"
  multi_az_enabled          = var.environment == "prod"

  at_rest_encryption_enabled  = true
  transit_encryption_enabled  = true
}

resource "aws_elasticache_subnet_group" "redis" {
  name       = "commercecms-${var.environment}-redis"
  subnet_ids = module.vpc.private_subnets
}

resource "aws_security_group" "redis" {
  name   = "commercecms-${var.environment}-redis"
  vpc_id = module.vpc.vpc_id

  ingress {
    from_port   = 6379
    to_port     = 6379
    protocol    = "tcp"
    security_groups = [module.eks.cluster_security_group_id]
  }
}

# ============================================================
# CLOUDFLARE
# ============================================================

resource "cloudflare_zone" "main" {
  zone = "commercecms.com"
  plan = "business"
}

# R2 Bucket for media storage
resource "cloudflare_r2_bucket" "media" {
  name       = "commercecms-media-${var.environment}"
  location   = "WEUR"  # Western Europe
  permission = "public-read"  # S3-style public access via CDN
}

# Cloudflare Workers for edge computing (preview rendering, auth)
resource "cloudflare_worker_script" "preview_renderer" {
  name    = "preview-renderer"
  content = file("${path.module}/workers/preview-renderer.js")
}

resource "cloudflare_worker_route" "preview" {
  zone_id = cloudflare_zone.main.id
  pattern = "preview.commercecms.com/*"
  script  = cloudflare_worker_script.preview_renderer.name
}

# Page Rules for caching
resource "cloudflare_page_rule" "cdn_cache" {
  zone_id = cloudflare_zone.main.id
  target  = "cdn.commercecms.com/*"
  actions = {
    cache_level        = "cache_everything"
    edge_cache_ttl     = 604800
    browser_cache_ttl  = 604800
    automatic_https_rewrites = "on"
  }
}

# ============================================================
# MONITORING (Grafana Cloud)
# ============================================================

resource "grafana_cloud_stack" "main" {
  name        = "commercecms-${var.environment}"
  slug        = "commercecms-${var.environment}"
  region_slug = "eu"
}

# Tempo (tracing)
resource "grafana_cloud_stack_service_account" "tempo" {
  stack_slug = grafana_cloud_stack.main.slug
  name       = "tempo-push"
  role       = "MetricsPublisher"
}

# Loki (logging)
resource "grafana_cloud_stack_service_account" "loki" {
  stack_slug = grafana_cloud_stack.main.slug
  name       = "loki-push"
  role       = "MetricsPublisher"
}

# ============================================================
# OUTPUTS
# ============================================================

output "eks_cluster_endpoint" {
  value = module.eks.cluster_endpoint
}

output "database_endpoint" {
  value = module.aurora_postgresql.cluster_endpoint
}

output "redis_endpoint" {
  value = aws_elasticache_replication_group.redis.primary_endpoint_address
}

output "r2_bucket_name" {
  value = cloudflare_r2_bucket.media.name
}
