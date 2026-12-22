# Clean Architecture Layer Templates (`ApexTrade`)

## 1. Application Service Method & `Result<T>` Contract
```csharp
// Exchange.Application/Interfaces/IExampleService.cs
public interface IExampleService
{
    Task<Result<ExampleDto>> ExecuteAsync(Guid userId, CreateExampleRequest req, CancellationToken ct = default);
}
```

## 2. Thin API Controller Pattern (`Exchange.API/Controllers/`)
Controllers extract `userId` from JWT `ClaimTypes.NameIdentifier` and delegate 100% of logic to the Application interface:
```csharp
[Authorize]
[ApiController]
[Route("api/[controller]")]
public class ExampleController : ControllerBase
{
    private readonly IExampleService _service;
    public ExampleController(IExampleService service) => _service = service;

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateExampleRequest req, CancellationToken ct)
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var result = await _service.ExecuteAsync(userId, req, ct);
        return result.IsSuccess
            ? StatusCode(result.StatusCode, result.Data)
            : StatusCode(result.StatusCode, new { error = result.Error });
    }
}
```

## 3. DI Lifetime Safety Rule (`Program.cs`)
`BackgroundService` (`IHostedService`) instances are **Singletons**. Never inject a `Scoped` service (like `AppDbContext` or `IOrderService`) directly into a `BackgroundService` constructor — inject `IServiceScopeFactory` and call `using var scope = _scopeFactory.CreateScope();` per tick.
