using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CoreX.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class PaymentFee : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "PaymentFee",
                table: "Orders",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PaymentFee",
                table: "Orders");
        }
    }
}
