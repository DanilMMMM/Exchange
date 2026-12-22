using Exchange.Domain.Common;

namespace Exchange.Domain.Entities;

public class McpApiKey : BaseEntity
{
    public Guid UserId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string KeyPrefix { get; set; } = string.Empty;
    public string KeyHash { get; set; } = string.Empty;
    public bool AllowTrading { get; set; } = true;
    public bool IsActive { get; set; } = true;
    public DateTime? LastUsedAt { get; set; }

    public User User { get; set; } = null!;
}
